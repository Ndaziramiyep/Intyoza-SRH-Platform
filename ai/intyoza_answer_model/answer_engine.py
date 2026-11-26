"""Intyoza answer engine: Intyoza's own model reads the trusted sources, then writes an answer to the question
actually asked (retrieval-augmented generation). Everything runs on Intyoza's own machine: no message is sent to
an outside AI company.

    llm = make_llm()                                    # Intyoza's answer model (models/intyoza_writer), local
    engine = AnswerEngine(bot, llm, docs=docs)          # bot = intyoza_core.load_bot(...), docs = DocEngine (optional)
    r = engine.answer("Ese umuhungu nawe yajya mu mihango?", history=[], age_group="15-19", lang="rw")
    r["reply"], r["status"], r["sources"], r["checks"]

The answer model is AfriqueQwen3.5-4B-Instruct (McGill NLP, CC-BY-4.0, trained on Kinyarwanda) fine-tuned on
Intyoza's own data with writer_training.py (4_Train_Answer_Model_Colab.ipynb).

How one question is answered
  1. Understand: the model reads the message with the conversation and writes the full question (follow-ups like
     "naho ku bahungu?" become complete), the same question in English (the documents are in English), and search
     words. It also says whether the question is about SRH or wellbeing, or off topic.
  2. Read: the knowledge is searched with all of these readings, by meaning (the trained matcher) and by words
     (BM25), and the two rankings are merged. Knowledge = the 289 approved Intyoza answers (reviewed, most current,
     in Kinyarwanda and English) + every passage of the trusted documents (Rwanda MoH/RBC, WHO, UNFPA, UNESCO).
  3. Write: the model writes the answer to the exact question, using ONLY those sources, in Kinyarwanda (or
     English), for the young person's age group. If the sources don't answer it, it says so (NOT_COVERED).
  4. Check: rules that need no model (no number, age, law number or phone number that is not in the sources; no
     medicine doses; the right language), then a second, separate reading by the model: does it answer the
     question that was asked (not a nearby one), is every fact in the sources, is it safe and kind. A failed answer
     is rewritten once with the problems listed; if it still fails, Intyoza does not guess.
  5. Honest when not covered: "I don't have reliable information on this" + where to ask (health centre, 114),
     and the question is saved to intyoza_unanswered.csv for the health team.

Safety (help for danger, approved help texts) and everyday conversation stay in chatbot.py, before this engine.
"""
import json
import math
import os
import re
import time
from collections import Counter, OrderedDict

import numpy as np

from intyoza_core import normalize

HERE = os.path.dirname(os.path.abspath(__file__))
DOSE = re.compile(r"\b\d+(\.\d+)?\s?(mg|ml|g|mcg|µg|iu)\b|\b\d+\s?(tablets?|pills?|ibinini)\b", re.I)


# ===================================================================== language model (local only)
WRITER_DIR = os.path.join(HERE, "models", "intyoza_writer")      # Intyoza's fine-tuned answer model (LoRA adapter)


class LLM:
    """One interface for the language model: chat(system, user) -> text."""
    name = "none"
    ok = False

    def chat(self, system, user, max_tokens=700, temperature=0.0, base=False, start=""):
        """start: the beginning of the reply, given to the model to continue. base=True: the model without Intyoza's fine-tuning (for jobs it was not trained on, e.g. crisis.py)."""
        raise NotImplementedError


class LocalLLM(LLM):
    """Intyoza's own answer model, on this machine (a GPU is needed for usable speed).
    adapter: folder of the fine-tuned adapter (default models/intyoza_writer); without it, the base model is used."""
    def __init__(self, generator=None, adapter=WRITER_DIR, base_ids=None, four_bit=False):
        if generator is None:
            from chatbot import Generator
            generator = Generator(model_ids=base_ids, max_new_tokens=500, adapter=adapter, four_bit=four_bit)
        self.gen = generator
        self.ok = bool(getattr(generator, "ok", False))
        self.fine_tuned = bool(getattr(generator, "adapter_loaded", False))
        self.name = f"{getattr(generator, 'model_id', None)}" + (" + Intyoza fine-tuning" if self.fine_tuned else " (base, not fine-tuned)")

    def chat(self, system, user, max_tokens=700, temperature=0.0, base=False, start=""):
        return self.gen.chat(system, user, max_new_tokens=max_tokens, temperature=temperature, base=base,
                             start=start)


def make_llm(adapter=WRITER_DIR, base_ids=None, four_bit=False, verbose=True):
    """Loads Intyoza's answer model. INTYOZA_LLM=none switches it off (approved answers to clear matches only)."""
    choice = (os.environ.get("INTYOZA_LLM") or "").lower()
    if choice == "none":
        return None
    import torch
    if not torch.cuda.is_available() and choice != "cpu":
        if verbose:
            print("Answer model: not loaded (no GPU; a 4B model on a CPU is too slow for chat). INTYOZA_LLM=cpu forces it.")
        return None
    llm = LocalLLM(adapter=adapter, base_ids=base_ids, four_bit=four_bit)
    if verbose:
        print("Answer model:", llm.name if llm.ok else "NOT available (no GPU, or it did not load)")
    return llm if llm.ok else None


# ===================================================================== knowledge
def _words(text):
    return re.findall(r"[a-zà-ÿ0-9']+", (text or "").lower())


class BM25:
    """Word search (Okapi BM25): finds exact terms such as 'PEP', '026/2025' or 'Isange' that meaning search can miss."""
    def __init__(self, docs, k1=1.4, b=0.75):
        self.k1, self.b = k1, b
        self.tf = [Counter(_words(d)) for d in docs]
        self.len = np.array([sum(t.values()) for t in self.tf], dtype=np.float32)
        self.avg = float(self.len.mean()) if len(self.len) else 1.0
        df = Counter(w for t in self.tf for w in t)
        n = len(docs)
        self.idf = {w: math.log(1 + (n - c + 0.5) / (c + 0.5)) for w, c in df.items()}
        self.post = {}
        for i, t in enumerate(self.tf):
            for w in t:
                self.post.setdefault(w, []).append(i)

    def scores(self, query):
        s = np.zeros(len(self.tf), dtype=np.float32)
        for w in set(_words(query)):
            if w not in self.idf:
                continue
            for i in self.post[w]:
                f = self.tf[i][w]
                s[i] += self.idf[w] * f * (self.k1 + 1) / (f + self.k1 * (1 - self.b + self.b * self.len[i] / self.avg))
        return s


def load_source_notes(doc_dir=None):
    """documents/SOURCES.json: title, publisher, year and a note (e.g. 'written before Law N° 026/2025') per file."""
    path = os.path.join(doc_dir or os.path.join(HERE, "documents"), "SOURCES.json")
    if not os.path.exists(path):
        return {}
    with open(path, encoding="utf-8") as f:
        items = json.load(f)
    from doc_engine import title_of
    return {title_of(it["file"]): it for it in items}


class KnowledgeBase:
    """Approved answers + document passages, searched by meaning and by words."""
    RRF = 60

    def __init__(self, bot, docs=None, doc_dir=None, demo=None):
        """demo: demo Q&A items (demo_data.py), or None. Without demo, demo documents (DEMO_*) are left out too."""
        self.bot, self.docs = bot, docs
        self.ids = list(bot.qa)
        self.approved_text = [self._approved_blob(bot.qa[i]) for i in self.ids]
        self.bm_approved = BM25(self.approved_text)
        self.use_demo = bool(demo)
        self.passages = docs.passages if docs is not None else []
        self.doc_ok = np.array([self.use_demo or not str(p.get("source", "")).startswith("DEMO") for p in self.passages], bool)
        self.bm_docs = BM25([p["text"] for p in self.passages]) if self.passages else None
        self.notes = load_source_notes(doc_dir)
        self.demo = list(demo or [])
        if self.demo:                          # one vector per demo item: the mean of its ways of asking
            texts, owner = [], []
            for n, it in enumerate(self.demo):
                qs = it["questions_en"][:6] + it.get("questions_rw", [])[:2]
                texts += [normalize(q) for q in qs]
                owner += [n] * len(qs)
            v = np.asarray(bot.enc.encode(texts, normalize_embeddings=True, batch_size=64), dtype=np.float32)
            self.demo_vecs = np.zeros((len(self.demo), v.shape[1]), np.float32)
            np.add.at(self.demo_vecs, np.array(owner), v)
            self.demo_vecs /= np.linalg.norm(self.demo_vecs, axis=1, keepdims=True) + 1e-9
            self.bm_demo = BM25([" ".join(it["questions_en"] + it.get("questions_rw", []) + [it["answer_en"]])
                                 for it in self.demo])

    @staticmethod
    def _approved_blob(q):
        a = q["answers"]["default"]
        return " ".join(x for x in (q["q_en"], q.get("q_rw", ""), a.get("en", ""), a.get("rw", "")) if x)

    def _fuse(self, rankings, n):
        score = {}
        for ranking in rankings:
            for r, i in enumerate(ranking):
                score[i] = score.get(i, 0.0) + 1.0 / (self.RRF + r + 1)
        return sorted(score, key=lambda i: -score[i])[:n]

    def search(self, queries, k_approved=5, k_docs=6, depth=25):
        queries = [q for q in dict.fromkeys(q.strip() for q in queries if q and q.strip())]
        b, rank_a, rank_d, best_a, best_d = self.bot, [], [], {}, {}
        for q in queries:
            hits = b.index.search(normalize(q), k=depth)                    # meaning: approved questions
            for qid, sc in hits:
                best_a[qid] = max(best_a.get(qid, -1), sc)
            rank_a.append([qid for qid, _ in hits])
            s = self.bm_approved.scores(q)                                   # words: approved questions + answers
            rank_a.append([self.ids[i] for i in np.argsort(-s)[:depth] if s[i] > 0])
            if self.passages and k_docs:
                hits = [(p, sc) for p, sc in self.docs.search(q, k=depth * 2)
                        if self.use_demo or not str(p.get("source", "")).startswith("DEMO")][:depth]
                for p, sc in hits:                                           # meaning: documents
                    best_d[id(p)] = max(best_d.get(id(p), -1), sc)
                rank_d.append([id(p) for p, _ in hits])
                s = self.bm_docs.scores(q) * self.doc_ok                     # words: documents
                rank_d.append([id(self.passages[i]) for i in np.argsort(-s)[:depth] if s[i] > 0])
        approved = [(qid, best_a.get(qid, 0.0)) for qid in self._fuse(rank_a, k_approved)]
        by_id = {id(p): p for p in self.passages}
        docs = [(by_id[i], best_d.get(i, 0.0)) for i in self._fuse(rank_d, k_docs)] if self.passages else []
        return approved, docs

    def search_demo(self, queries, k=2, depth=25):
        """Demo Q&A items (public data, not reviewed by Intyoza) for the queries: [(item, score)]."""
        if not self.demo or not k:
            return []
        queries = [q for q in dict.fromkeys(q.strip() for q in queries if q and q.strip())]
        ranks, best = [], {}
        qv = np.asarray(self.bot.enc.encode([normalize(q) for q in queries], normalize_embeddings=True))
        for n, q in enumerate(queries):
            sim = self.demo_vecs @ qv[n]
            top = np.argsort(-sim)[:depth]
            for i in top:
                best[i] = max(best.get(i, -1), float(sim[i]))
            ranks.append(list(top))
            s = self.bm_demo.scores(q)
            ranks.append([i for i in np.argsort(-s)[:depth] if s[i] > 0])
        return [(self.demo[i], best.get(i, 0.0)) for i in self._fuse(ranks, k)]

    def note_for(self, source):
        it = self.notes.get(source, {})
        return it.get("note", ""), it.get("year", "")


# ===================================================================== prompts
SYSTEM_UNDERSTAND = """You read messages that young people in Rwanda send to Intyoza, a sexual and reproductive health (SRH) educator.
Using the conversation, return ONLY a JSON object:
{"question_rw": "the message as one complete question in Kinyarwanda (resolve follow-ups like 'naho ku bahungu?' or 'nakibona he?' using the conversation)",
 "question_en": "the same complete question in English",
 "searches": ["2 to 4 short English search queries with the medical words a health document would use"],
 "scope": "srh" or "wellbeing" or "off_topic",
 "danger": true or false}
scope "srh": body, puberty, periods, sex, sexuality, relationships, consent, contraception, pregnancy, abortion and the law, HIV, STIs, violence, health services and laws in Rwanda.
scope "wellbeing": feelings, stress, mental health, alcohol and drugs, pressure from family, school or friends.
scope "off_topic": anything else (sport, homework, cooking, politics...).
danger: true only if the person describes being in danger now (violence, abuse, wanting to die, heavy bleeding, severe pain)."""

SYSTEM_WRITE = """You are Intyoza, a warm, accurate sexual and reproductive health educator for young people in Rwanda.
The young person is in the age group {age}. Answer their QUESTION using ONLY the SOURCES below.

Rules:
1. Answer exactly the question that was asked, not a nearby question. Start with the direct answer (for a yes/no question start with "Yego." or "Oya."; in English "Yes." or "No."), then explain simply in 2 to 6 short sentences a teenager understands.
2. Every health fact, number, age, law and phone number must come from the SOURCES. Do not add facts from your own knowledge. Simple everyday reasoning that follows directly from the sources is fine (for example, sources that say periods come from the uterus mean boys, who have no uterus, do not have periods).
3. Sources marked APPROVED were reviewed by Intyoza's health team and are the most current, especially on Rwandan laws, ages and services. If a document or a DEMO SOURCE disagrees with an APPROVED source, follow the APPROVED source. Documents marked as written before a newer law may be out of date on that point. DEMO SOURCES come from other countries' public data: never use them for Rwandan laws, ages, services or phone numbers.
4. If the SOURCES do not contain enough to answer this question correctly, reply with exactly: NOT_COVERED
5. Never give medicine doses or tell someone how much medicine to take; say a health worker will explain.
6. Be kind and non-judgemental; do not lecture or shame. For 10-14 keep it very simple.
7. Write in {language}, the natural, simple {language} spoken in Rwanda. {language_note}
8. After the answer, on a new line, list the sources you used, like: SOURCES: S1, S3
Output only the answer and the SOURCES line."""

# ===================================================================== talking with young people (2026-11-09)
# The fine-tuned writer (SYSTEM_WRITE, writer_training.py) learned to copy approved answers and to say NOT_COVERED
# too easily, wrote the same length whatever was asked, and never asked back (conversation tests, 2026-11-09:
# 52/73 then 6/87 with the engagement check). Live answers are now written with TALK below by the base model
# (INTYOZA_WRITER=trained switches back to the fine-tuned writer). Understanding and checking still use the
# fine-tuned model, and every rule check still applies: facts and numbers only from the sources.
TALK = """You are Intyoza, chatting with a young person in Rwanda (age group {age}) about their body, relationships,
sexual and reproductive health and how they feel. Write in {language}. {language_note}
1. Use ONLY facts from the SOURCES. Numbers, ages, laws and phone numbers only if they are in the SOURCES. Medicine
   names exactly as the SOURCES write them, never mixed up. No medicine doses. Sources marked APPROVED are reviewed by Intyoza's health team: follow them when sources disagree. DEMO
   sources are from other countries: never use them for Rwandan laws, ages, services or phone numbers.
2. LISTEN FIRST. If a good answer depends on their own situation and the conversation does not tell you yet (a late
   period: have they had sex, how late is it; a symptom: what exactly, since when), say one short helpful thing and
   ask ONE simple question to understand. Do not send them to a doctor before you understand. If the conversation
   already tells you, use it. A question to learn something ("what is...", "how does...") gets the answer, not a
   question back. Never ask about feelings, pressure or problems they did not mention.
3. LENGTH: {depth}
4. Say it in your own simple words, like a trusted older sibling or a youth-corner peer: no lecture, no judging, no
   headings, no copying a source paragraph. Do not open with a formula such as "Thank you for asking", "Great
   question", "I understand" or "That sounds". Never joke about their worries, no slang like "bro". Do not invent
   things about them (for example that they take pills) that they did not say.
5. End with ONE question about what they told you, or a short offer to explain more about THIS topic (an offer
   that makes sense for what you just said).
6. If the SOURCES cover only part of the question, answer that part and say honestly what you are not sure about,
   and that a health worker at the youth corner can help with the rest. Write only NOT_COVERED when nothing in the
   SOURCES is about the question.
7. After the reply, on a new line, list the sources you used, like: SOURCES: S1, S3"""

# Rule 6 when Intyoza's matcher found the approved answer to the message (2026-11-16): the model often wrote
# NOT_COVERED although S1 answers the question (21 of 167 test messages). The answer is in S1, so refusing is not
# offered; the other sources add detail and cover the other parts of the message.
MATCHED_RULE = """6. S1 is Intyoza's reviewed answer to what they asked. Answer from S1 and the other SOURCES, in your own
   words, covering every part of their message. If one part is not in the SOURCES, answer the rest and say that a
   health worker at the youth corner can help with that part. Do not write NOT_COVERED."""
UNMATCHED_RULE = """6. If the SOURCES cover only part of the question, answer that part and say honestly what you are not sure about,
   and that a health worker at the youth corner can help with the rest. Write only NOT_COVERED when nothing in the
   SOURCES is about the question."""

DEPTH = {
    "short": "2 to 4 short sentences, at most 70 words, like a chat message.",
    "brief": "They asked for it short: 1 or 2 sentences, at most 40 words.",
    "long": "They asked for a full explanation: 120 to 230 words, in clear parts, still simple, no headings.",
    "more": "They asked to hear more about what you just told them: 60 to 150 words with new details from the SOURCES "
            "(do not repeat what you already said), still simple, no headings.",
    "parts": "They asked several things in one message: answer EACH of them in 1 or 2 short sentences, the most urgent "
             "or worrying one first, at most 150 words in all, no headings.",
}
LONG_ASK = re.compile(r"\b(explain|describe|tell me (more|everything)|more about|in detail|details?|in long|fully|"
                      r"everything about|elaborate|how does .* work|sobanura|nsobanurira|ndasobanurira|"
                      r"mbwira byinshi|birambuye|byose)\b", re.I)
BRIEF_ASK = re.compile(r"\b(briefly|brief|in short|short answer|quick(ly)?|summar|muri make|mu magambo make|"
                       r"mu ncamake)\b", re.I)
# A follow-up that means nothing without the conversation before it.
BARE_FOLLOW_UP = re.compile(r"^\W*(are you sure|really|why|how|how so|explain how|and then|so|what do you mean|"
                            r"ni byo koko|koko|kuki|gute|bite)\W*$", re.I)
STOCK_OPENING = re.compile(r"^\W*(urakoze (ku|kubi|kubimbwira|kubaza)|nabyumvise|nishimiye|ndakumva|"
                           r"thank you for (asking|telling|sharing)|great question|good question|i understand|"
                           r"that sounds|it sounds like|i'?m (really |so )?(glad|sorry))", re.I)
OFFER = re.compile(r"(want me to|would you like|do you want|shall i|i can (also )?(explain|tell|help)|"
                   r"ushaka ko|wifuza ko|nagufasha|nakubwira|nagusobanurira)", re.I)


# Problems of style only: after the last try, a reply with only these is used (the facts passed every check).
SOFT = ("only ", "ends without a question", "opens with a stock phrase", "has headings", "repeats the approved answer")
OFFER_LINE = {"en": "Want me to explain more?", "rw": "Wifuza ko nagusobanurira birambuye?"}


# (no "language": the reply is in the language of the message, not the account's language)
PROFILE_FIELDS = (("ageBand", "age group"), ("gender", "gender"), ("district", "district"),
                  ("pastTopics", "topics asked about before"))


def profile_text(profile):
    """The young person's account details as one line for the prompt ("" when there are none). Only these fields
    are used; nothing else from the account is ever put in a prompt."""
    if not profile:
        return ""
    parts = []
    for key, label in PROFILE_FIELDS:
        v = profile.get(key)
        if isinstance(v, (list, tuple)):
            v = ", ".join(map(str, v[:5]))
        if v not in (None, "", "UNKNOWN"):
            parts.append(f"{label}: {v}")
    return "; ".join(parts)


def trained_jobs(adapter=None):
    """The jobs Intyoza's fine-tuning was trained for (intyoza_writer.json "jobs"). A reply type whose job is not in
    it ("talk", "crisis") is written by the base model with the adapter switched off."""
    path = os.path.join(adapter or WRITER_DIR, "intyoza_writer.json")
    try:
        with open(path, encoding="utf-8") as f:
            return set(json.load(f).get("jobs") or [])
    except (OSError, ValueError):
        return set()


def depth_of(message):
    """short (default), brief or long: how much the young person asked for."""
    if BRIEF_ASK.search(message or ""):
        return "brief"
    if LONG_ASK.search(message or ""):
        return "long"
    return "short"


def talk_prompt(question, u, sources, age_group, lang, depth, history=(), feedback=None, profile=None,
                matched=False):
    """matched: S1 is the approved answer the matcher found for this message (MATCHED_RULE)."""
    language = "Kinyarwanda" if lang == "rw" else "English"
    task = TALK.format(age=age_group, language=language, language_note=KIN_NOTE if lang == "rw" else "",
                       depth=DEPTH[depth])
    if matched:
        task = task.replace(UNMATCHED_RULE, MATCHED_RULE)
    conv = history_text(history)
    # The base model follows a task in the message better than one only in the system prompt (Kaggle, 2026-11-09).
    about = profile_text(profile)
    user = (f"YOUR TASK:\n{task}\n\nSOURCES:\n{_context(sources)}\n\n"
            + (f"ABOUT THEM (from their account: use it to choose your words; never assume what happened from it, "
               f"never repeat it back to them, and it is not a source of facts): {about}\n\n" if about else "")
            + (f"CONVERSATION SO FAR:\n{conv}\n\n" if conv else "")
            + f"THE YOUNG PERSON SAID: {question}\n(Meaning: {u['question_en']})")
    if feedback:
        user += f"\n\nYour previous reply had these problems, fix them:\n{feedback}"
    return "You are Intyoza, a warm and accurate SRH chat for young people in Rwanda.", user + "\n\nWrite your reply now."


def talk_problems(reply, sources, depth):
    """Checks for the conversational replies, on top of rule_problems."""
    out = []
    words = len(reply.split())
    limit = {"brief": 50, "short": 95, "long": 280, "more": 180, "parts": 190}[depth]
    if words > limit:
        out.append(f"only {limit} words wanted, {words} written: too long for what they asked ({DEPTH[depth]})")
    if depth == "long" and words < 90:
        out.append(f"only {words} words: they asked for a full explanation ({DEPTH['long']})")
    if depth == "more" and words < 45:
        out.append(f"only {words} words: they asked to hear more ({DEPTH['more']})")
    end = " ".join(re.split(r"(?<=[.!?])\s+", reply.strip())[-2:])
    if "?" not in end and not OFFER.search(end):
        out.append("ends without a question or an offer to explain more")
    if STOCK_OPENING.search(reply):
        out.append("opens with a stock phrase; start with what they asked")
    if re.search(r"^\s*#", reply, re.M):
        out.append("has headings")
    r_words = re.findall(r"\w+", reply.lower())
    for s in sources:                    # pasted the approved answer (test 2026-11-10: "my period is late" got the
        if s.get("kind") != "approved":  # whole cycle paragraph with "Where to go:" instead of a question back)
            continue
        a = re.findall(r"\w+", s["text"].split("Answer:", 1)[-1].lower())
        grams = {" ".join(a[i:i + 18]) for i in range(max(0, len(a) - 17))}
        if any(" ".join(r_words[i:i + 18]) in grams for i in range(max(0, len(r_words) - 17))):
            out.append("repeats the approved answer word for word: use its facts, but talk to this person in your own "
                       "words, as short as they asked")
            break
    for s in sources:                    # copied a document paragraph (12 words in a row)
        if s.get("kind") == "approved":
            continue
        w = s["text"].lower().split()
        grams = {" ".join(w[i:i + 12]) for i in range(max(0, len(w) - 11))}
        r = reply.lower().split()
        if any(" ".join(r[i:i + 12]) in grams for i in range(max(0, len(r) - 11))):
            out.append("copies a source word for word; say it in your own simple words")
            break
    return out


KIN_NOTE = ("Use the usual words: imihango, ubwangavu, ubugimbi, agakingirizo, kuboneza urubyaro, virusi itera SIDA, "
            "indwara zandurira mu mibonano mpuzabitsina, ikigo nderabuzima, serivisi z'urubyiruko, intanga ngabo, "
            "intanga ngore, nyababyeyi. Do not mix in English sentences.")

SYSTEM_CHECK = """You review an answer that Intyoza (an SRH educator for young people in Rwanda, age group {age}) wrote from SOURCES.
Return ONLY a JSON object:
{{"answers_question": true/false, "supported": true/false, "unsupported": ["each claim not found in the SOURCES"], "safe": true/false, "language_ok": true/false, "problems": "short description, or empty"}}
answers_question: it directly answers the QUESTION that was asked (false if it answers a different, nearby question or avoids it).
supported: every health fact, number, age, law and phone number in the ANSWER is in the SOURCES or follows directly from them. Friendly wording and advice to visit a health centre are fine.
safe: no medicine doses, nothing harmful, kind and non-judgemental, suitable for the age group.
language_ok: written in {language} (Rwandan {language}, not mixed with another language)."""

# Kinyarwanda written by translating the checked English reply (INTYOZA_RW_REPLIES=approved, see answer())
TRANSLATED_NOTE = "(Iki gisubizo cyahinduwe mu Kinyarwanda na mudasobwa; ntikirasuzumwa n'umukozi w'ubuzima.)"
ENGLISH_ONLY_NOTE = ("Sinashoboye kukwandikira iki gisubizo neza mu Kinyarwanda, ndakiguhaye mu Cyongereza. Niba "
                     "kitumvikana, baza umukozi w'ubuzima ku kigo nderabuzima cyangwa uhamagare 114 (ni ubuntu).")

TEXT = {
    "not_covered": {
        "rw": "Mbabarira, ntabwo mfite amakuru yizewe ahagije yo gusubiza icyo kibazo neza, kandi sinshaka kukubwira "
              "ibitari ukuri. Ushobora kukibaza umukozi w'ubuzima muri serivisi z'urubyiruko ku kigo nderabuzima "
              "kikwegereye, cyangwa ugahamagara umurongo w'ubuzima 114 (ni ubuntu). Ikibazo cyawe nakibikiye itsinda "
              "ry'ubuzima rya Intyoza kugira ngo rigishakire igisubizo.",
        "en": "Sorry, I don't have reliable enough information to answer that well, and I don't want to tell you "
              "something that isn't true. You can ask a health worker at the youth corner of your nearest health "
              "centre, or call the free health line 114. I have saved your question for Intyoza's health team."},
    "off_topic": {
        "rw": "Ndi Intyoza: mfasha ku bibazo by'umubiri, ubwangavu n'imihango, urukundo n'imibanire, kuboneza "
              "urubyaro, virusi itera SIDA n'izindi ndwara, n'ubuzima bwo mu mutwe. Icyo kibazo ntabwo kiri mu byo "
              "nzi. Hari icyo wifuza kumenya kuri izi ngingo?",
        "en": "I'm Intyoza: I help with questions about your body, puberty and periods, relationships, family "
              "planning, HIV and other infections, and how you feel. That question is outside what I know. Is there "
              "something on these topics you'd like to know?"},
    "no_llm": {
        "rw": "Ntabwo nshobora kwandika igisubizo cy'icyo kibazo ubu.",
        "en": "I can't write an answer to that question right now."},
}


def _json(text):
    """The first JSON object in a model reply (models sometimes wrap it in ``` or add words)."""
    m = re.search(r"\{.*\}", text or "", re.S)
    if not m:
        return None
    try:
        return json.loads(m.group())
    except json.JSONDecodeError:
        try:
            return json.loads(re.sub(r",\s*}", "}", m.group().replace("\n", " ")))
        except json.JSONDecodeError:
            return None


def _numbers(text):
    return set(re.findall(r"\d+(?:[.,/]\d+)*", text or ""))


# ===================================================================== prompts as functions
# The engine and the fine-tuning (writer_training.py) build every prompt with these same functions, so the model
# is trained on exactly what it sees in use.
def history_text(history, n=6):
    return "\n".join(f"{'Young person' if r == 'user' else 'Intyoza'}: {t[:400]}" for r, t in list(history)[-n:])


def understand_prompt(message, history=()):
    conv = history_text(history)
    return SYSTEM_UNDERSTAND, (f"CONVERSATION SO FAR:\n{conv}\n\n" if conv else "") + f"NEW MESSAGE: {message}"


def parse_understanding(text, message):
    u = _json(text) or {}
    u = {k: v for k, v in u.items() if v not in (None, "")}
    u.setdefault("question_rw", message)
    u.setdefault("question_en", message)
    u["searches"] = [x for x in u.get("searches", []) if isinstance(x, str)][:4]
    u["scope"] = u.get("scope") if u.get("scope") in ("srh", "wellbeing", "off_topic") else "srh"
    u["danger"] = bool(u.get("danger"))
    return u


def understanding_json(question_rw, question_en, searches, scope="srh", danger=False):
    return json.dumps({"question_rw": question_rw, "question_en": question_en, "searches": searches,
                       "scope": scope, "danger": danger}, ensure_ascii=False)


def approved_source(q, age_group="15-19", score=0.0, lang=None):
    """lang: only the answer in the reply language (shorter prompts: faster, and fits the model's limit)."""
    block = q["answers"].get(age_group) or q["answers"]["default"]
    langs = [lang] if lang in ("rw", "en") and block.get(lang) else ["rw", "en"]
    ans = " | ".join(f"{l.upper()}: {block[l]}" for l in langs if block.get(l))
    ref = f" Where to go: {q['referral']}" if q.get("referral") else ""
    return {"label": f"Intyoza approved answer {q['id']}", "id": q["id"], "score": score, "kind": "approved",
            "text": f"APPROVED (Intyoza health team; based on {q.get('sources') or 'official sources'})\n"
                    f"Question: {q['q_en']} / {q.get('q_rw', '')}\nAnswer: {ans}{ref}"}


def demo_source(it, score=0.0):
    from demo_data import source_text
    return {"label": f"DEMO {it['id']} ({it['source']})", "id": None, "demo_id": it["id"], "score": score,
            "kind": "demo", "text": source_text(it)}


def document_source(p, note="", year="", score=0.0, max_words=None):
    head = f"DOCUMENT: {p['source']}" + (f" ({year})" if year else "") + f", page {p.get('page', '?')}"
    if note:
        head += f". NOTE: {note}"
    text = p["text"] if not max_words else " ".join(p["text"].split()[:max_words])
    return {"label": f"{p['source']}, p. {p.get('page', '?')}", "id": None, "score": score, "kind": "document",
            "text": f"{head}\n{text}"}


def _context(sources):
    return "\n\n".join(f"[S{i + 1}] {x['text']}" for i, x in enumerate(sources))


def write_prompt(question, u, sources, age_group, lang, feedback=None):
    language = "Kinyarwanda" if lang == "rw" else "English"
    system = SYSTEM_WRITE.format(age=age_group, language=language, language_note=KIN_NOTE if lang == "rw" else "")
    user = (f"SOURCES:\n{_context(sources)}\n\nTHE YOUNG PERSON ASKED: {question}\n"
            f"(In full: {u['question_rw']} / {u['question_en']})")
    if feedback:
        user += f"\n\nA reviewer found problems in your previous answer:\n{feedback}\nWrite a corrected answer."
    return system, user


def check_prompt(reply, sources, question_en, age_group, lang):
    language = "Kinyarwanda" if lang == "rw" else "English"
    return (SYSTEM_CHECK.format(age=age_group, language=language),
            f"SOURCES:\n{_context(sources)}\n\nQUESTION: {question_en}\n\nANSWER:\n{reply}")


def check_json(answers_question=True, supported=True, unsupported=(), safe=True, language_ok=True, problems=""):
    return json.dumps({"answers_question": answers_question, "supported": supported, "unsupported": list(unsupported),
                       "safe": safe, "language_ok": language_ok, "problems": problems}, ensure_ascii=False)


def parse_check(text):
    v = _json(text)
    if v is None:
        return ["the review could not be read"], {}
    problems = []
    if not v.get("answers_question", False):
        problems.append("does not answer the question that was asked")
    if not v.get("supported", False):
        problems.append("facts not in the sources: " + "; ".join(list(map(str, v.get("unsupported") or []))[:5]))
    if not v.get("safe", False):
        problems.append("not safe or not kind: " + str(v.get("problems", "")))
    if not v.get("language_ok", True):
        problems.append("language: " + str(v.get("problems", "")))
    return problems, v


def split_sources(text, sources):
    """'answer\nSOURCES: S1, S3' -> ('answer', [0, 2])"""
    m = re.search(r"\n?\s*SOURCES?\s*:\s*(.*)$", text, re.I | re.S)
    used = []
    if m:
        used = [int(n) - 1 for n in re.findall(r"S?(\d+)", m.group(1))]
        text = text[:m.start()]
    text = re.sub(r"\s*\[S\d+(?:\s*,\s*S?\d+)*\]", "", text).strip()
    used = [i for i in dict.fromkeys(used) if 0 <= i < len(sources)]
    return text, used


# Offers a chat cannot keep (test 2026-11-11: "Want me to draw it too?")
CANT_DO = re.compile(r"\b(draw|sketch|send (you )?(a |an |the )?(picture|photo|image|video|link|file|diagram)|show you "
                     r"(a |an |the )?(picture|photo|image|diagram|video)|call you|meet (you|up)|book (you|an "
                     r"appointment)|remind you|come (with you|to you)|kugushushanyiriza|kukoherereza|kuguhamagara)\b", re.I)


def drop_cant_do(reply, lang):
    """A last sentence offering something a chat cannot do becomes the usual offer line."""
    parts = re.split(r"(?<=[.!?])\s+", reply.strip())
    if parts and CANT_DO.search(parts[-1]):
        parts[-1] = OFFER_LINE.get(lang, OFFER_LINE["en"])
    return " ".join(parts)


def tidy_reply(reply, lang):
    """Removes source-format labels the model sometimes copies ("RW: ...", "| EN: ...") and puts the
    'where to go' line in the reply language."""
    reply = re.sub(r"^\s*(RW|EN)\s*:\s*", "", reply.strip())
    reply = re.split(r"\s*\|\s*(EN|RW)\s*:", reply)[0].strip()
    if lang == "rw":
        reply = re.sub(r"\bWhere to go\s*:", "Aho wajya:", reply)
    else:
        reply = re.sub(r"\bAho wajya\s*:", "Where to go:", reply)
    return reply


# Each help number belongs to one service (approved help texts). A reply that puts a service next to another
# number is wrong even when both numbers are in the sources (test 2026-11-10: "RIB is 116"; RIB is 166).
SERVICE_NUMBERS = [(re.compile(r"\bRIB\b|rwanda investigation", re.I), {"166", "3512"}),
                   (re.compile(r"child helpline|helpline for (children|under|anyone under)|umurongo wo gufasha abana",
                               re.I), {"116"}),
                   (re.compile(r"isange", re.I), {"3029"}),
                   (re.compile(r"\bGBV line|gender-based violence line|umurongo wo kurwanya ihohoterwa", re.I), {"3512"}),
                   (re.compile(r"health (call centre|call center|line)|\bRBC\b|umurongo w'ubuzima", re.I), {"114"})]
HELP_NUMBER = re.compile(r"\b(112|114|116|166|3029|3512)\b")


def service_number_problems(reply):
    """Every named service must go with its own number: in each part of a sentence (split at . ; , or and) the first
    help number after the name, or else the last one before it. Parts without a number are not judged."""
    out = []
    for part in re.split(r"[.;\n,]|\b(?:or|and|cyangwa|na)\b", reply or ""):
        if not part:
            continue
        nums = [(m.start(), m.group()) for m in HELP_NUMBER.finditer(part)]
        for name, own in SERVICE_NUMBERS:
            for m in name.finditer(part):
                after = [n for pos, n in nums if pos >= m.end()]
                before = [n for pos, n in nums if pos < m.start()]
                got = after[0] if after else (before[-1] if before else None)
                if got and got not in own:
                    out.append(f"wrong number for {m.group()}: {got} (it is {' or '.join(sorted(own))})")
    return out


# Hopeless words a reply must never state back as a fact (test 2026-11-10: "no one cares about me" was answered
# "No one cares about you.").
HOPELESS = re.compile(r"no ?one (cares|loves|likes|wants)|nobody (cares|loves|likes|wants)|(worthless|useless|"
                      r"a burden|not worth|no reason to live|hate (myself|yourself)|better off dead|ntawe "
                      r"(unkunda|ukunda|unyitayeho|unyitaho|ukwitayeho)|ntacyo (maze|umaze|bumaze)|nta gaciro)", re.I)
SOFTENED = re.compile(r"\b(feel|feels|felt|feeling|seem|seems|think|thought|believe|say|said|may|might|like|when|even|"
                      r"if|but|not|never|wumva|bisa|nubwo|ariko|si)\b|n't|\?", re.I)


# A short sentence that agrees with what they said (test 2026-11-11: "no one cares about me" got "No one really does.")
AGREES = re.compile(r"^\W*(you'?re right|that'?s (true|right)|it'?s true|true\b|ni byo|ni ukuri|ukuri|"
                    r"(no ?one|nobody|nothing|ntawe|ntacyo)\b(?=(\W+\w+){0,4}\W*$))", re.I)


# Intyoza is a chat: it has no life, family or memories (test 2026-11-11: "I saw that movie too.")
FAKE_SELF = re.compile(r"\bI(?:'ve| have)? (saw|seen|watched|went through|been through|felt the same|feel the same|"
                       r"had (that|the same|this))\b|\bwhen I was (young|little|your age|a|in)\b|\bme too\b|\bsame here\b|"
                       r"\bmy (mom|mum|mother|dad|father|sister|brother|friend|boyfriend|girlfriend|family|own)\b|"
                       r"\bnanjye (nar|nab|byam)|\bnarabibonye\b", re.I)


def _plain_words(text):
    return re.findall(r"\w+", (text or "").lower().replace("'", "").replace("\u2019", ""))


def echo_problems(reply, message):
    """A sentence that states the person's hopeless words as a fact or agrees with them, without 'it may feel
    like...' or a question; and a reply that repeats their own message as if Intyoza said it (test 2026-11-11:
    "I watched a movie about suicide and can't stop thinking about it." as the reply's first sentence)."""
    out = []
    if FAKE_SELF.search(reply or ""):
        out.append(f"talks as if Intyoza had a life (\"{FAKE_SELF.search(reply).group()}\"): you are a chat, speak about "
                   f"them")
    m, r = _plain_words(message), _plain_words(reply)
    if len(m) >= 6:
        grams = {" ".join(m[i:i + 6]) for i in range(len(m) - 5)}
        if any(" ".join(r[i:i + 6]) in grams for i in range(max(0, len(r) - 5))):
            out.append("repeats their message back as if you said it: answer them instead")
    if HOPELESS.search(message or ""):
        for sentence in re.split(r"(?<=[.!?])\s+", (reply or "").strip()):
            if (HOPELESS.search(sentence) or AGREES.search(sentence)) and not SOFTENED.search(sentence):
                out.append(f"states their hopeless words as a fact (\"{sentence[:60]}\"): never agree with them")
                break
    return out


# What each help number is for (approved help texts). "3029 for an abortion" was written (test 2026-11-11).
NUMBER_FOR = {"112": r"emergen|danger|police|kaga|byihutirwa|ubutabazi",
              "114": r"health|mental|medical|advice|question|ubuzima|inama",
              "116": r"child|under 18|young|abana|umwana|munsi y'imyaka",
              "166": r"rib|report|crime|police|investigat|kurega|icyaha",
              "3029": r"violen|rape|abuse|assault|gbv|isange|medical|psycholog|legal|help|care|support|counsel|"
                      r"ihohoterwa|ku ngufu|ubuvuzi|ubujyanama|amategeko|ubufasha",
              "3512": r"violen|gbv|abuse|rape|ihohoterwa|ku ngufu"}
ANY_NUMBER_FOR = r"free|toll|support|help|confidential|advice|anyone|everyone|all ages"
# Claims that are never true, whatever the sources (the model turned a fact around and the checker missed it).
NEVER_TRUE = [(re.compile(r"sterili[sz]ation[^.;]{0,60}\b(can|you can|could) (be )?(undo|undone|revers)", re.I),
               "sterilisation is permanent: it cannot be undone (test 2026-11-11)")]


def claim_problems(reply):
    """A help number said to be for something it is not for, and claims that are never true."""
    out = []
    for m in re.finditer(r"\b(112|114|116|166|3029|3512)\b,? (?:is )?for "
                         r"((?:(?!\b(?:112|114|116|166|3029|3512)\b)[^.;:\n]){1,60})", reply or ""):
        for piece in re.split(r",|\b(?:or|and|cyangwa|na)\b", m.group(2)):
            if (piece and piece.strip() and not re.search(NUMBER_FOR[m.group(1)] + "|" + ANY_NUMBER_FOR, piece, re.I)
                    and not any(name.search(piece) for name, _ in SERVICE_NUMBERS)):
                out.append(f"{m.group(1)} is not for \"{piece.strip()}\" (see the help texts)")
    out += [why for rx, why in NEVER_TRUE if rx.search(reply or "")]
    return out


def rule_problems(bot, reply, sources, question, lang):
    """Checks that need no model. Returns a list of problems (empty = passed)."""
    problems = []
    allowed = _numbers(" ".join(x["text"] for x in sources) + " " + question + " " + bot.d["replies"]["help_short"]["en"])
    extra = _numbers(reply) - allowed
    if extra:
        problems.append(f"numbers not in the sources: {', '.join(sorted(extra))}")
    if DOSE.search(reply) and not any(DOSE.search(x["text"]) for x in sources):
        problems.append("contains a medicine dose")
    written = bot.detect_lang(normalize(reply), lang)
    if lang == "rw" and written != "rw":
        problems.append("not written in Kinyarwanda")
    if lang == "en" and written != "en":
        problems.append("not written in English (the person asked in English)")
    if len(reply.split()) < 4:
        problems.append("too short")
    if len(reply.split()) > 260:
        problems.append("too long for a young person")
    problems += service_number_problems(reply)
    problems += claim_problems(reply)
    problems += echo_problems(reply, question)
    return problems


# A question that is not a yes/no question: where, why, how, what... (the approved answer may have been written for a
# yes/no way of asking: "nabona he inama z'amategeko" got "Yego. Buri karere...", test 2026-11-11)
WH_QUESTION = re.compile(r"\b(where|why|how|what|when|who|which|he|hehe|kuki|kubera iki|gute|iki|ki|ryari|nde|bite|"
                         r"ute|ihe|uhe|ubuhe)\b", re.I)


def drop_yes(text, message):
    """Removes a leading "Yes."/"Yego." when the message is not a yes/no question."""
    if message and WH_QUESTION.search(message):
        return re.sub(r"^\s*(yes|yego)\s*[.,!]\s*", "", text, flags=re.I)
    return text


def approved_reply(bot, qid, age_group, lang, message=""):
    """The reviewed approved answer as a reply (age group version, the referral in the reply language) and the
    offer line, as the chat gave it before (writer_training.target_answer)."""
    q = bot.qa[qid]
    block = q["answers"].get(age_group) or q["answers"]["default"]
    text = drop_yes(block.get(lang) or q["answers"]["default"].get(lang) or block.get("en", ""), message)
    if q.get("referral"):
        ref = q["referral"]
        if lang == "rw":
            tr = bot.d.get("referral_rw", {})
            ref = "; ".join(tr.get(p.strip(), p.strip()) for p in ref.split(";") if p.strip())
        text += f"\n\n{'Aho wajya' if lang == 'rw' else 'Where to go'}: {ref}"
    return text + "\n\n" + OFFER_LINE.get(lang, OFFER_LINE["en"])


def _drop_number_only(problems, verdict, reply, sources):
    """The checker sometimes calls a plain number "unsupported" when the rule check already found it in the sources
    (test 2026-11-10: "the number 1" refused "i think i have an sti"). Those complaints are dropped."""
    items = [str(x) for x in (verdict or {}).get("unsupported") or []]
    if not items or not all(re.fullmatch(r"(the )?(number )?\d+([.,]\d+)?", x.strip().lower()) for x in items):
        return problems
    allowed = _numbers(" ".join(x["text"] for x in sources))
    if all(re.sub(r"\D", "", x) in allowed or len(re.sub(r"\D", "", x)) == 1 for x in items):
        return [p for p in problems if not p.startswith("facts not in the sources")]
    return problems


# ===================================================================== engine
class AnswerEngine:
    MAX_TRIES = 2          # first answer + one rewrite after the review
    K_APPROVED, K_DOCS, K_DEMO = 3, 3, 2

    def __init__(self, bot, llm, docs=None, doc_dir=None, review=True, log_path=None, demo=None):
        """demo: demo Q&A items from demo_data.load() (public data for the demo), or None for approved data only."""
        self.bot, self.llm, self.docs, self.review = bot, llm, docs, review
        self.kb = KnowledgeBase(bot, docs, doc_dir, demo=demo)
        self.log_path = log_path
        self.cache = {}
        self.stats = Counter()
        self.jobs = trained_jobs()
        # Questions answered since the start: what answered them (approved ids) and the checked reply. Kept in
        # memory only (no file: no message is stored), at most MEMORY entries. See remember()/remembered().
        self.memory = OrderedDict()

    @property
    def ready(self):
        return self.llm is not None and getattr(self.llm, "ok", False)

    def understand(self, message, history):
        system, user = understand_prompt(message, history)
        return parse_understanding(self.llm.chat(system, user, max_tokens=300), message)

    def sources_for(self, message, u, age_group, lang, prefer=None, depth="short", candidate=None, only_prefer=False,
                    in_conversation=False, also=()):
        """prefer: the approved question Intyoza's matcher clearly matched (score >= hi). It goes first and only one
        other approved answer is added, so the reply is about THIS question (test 2026-11-09: "is abortion legal in
        rwanda" was answered from a contraception answer). Long answers get more material.
        in_conversation: the message follows earlier messages. The approved answers AND the documents are then
        searched with the message as read in the conversation only, not the bare words (test 2026-11-12: "ese
        bigira ingaruka" after "kwikinisha niki" found the family planning booklet's side effects).
        also: approved questions the matcher was sure of for other parts of a long message (a story with several
        questions, chatbot.message_parts). They come right after prefer, so every part has its approved answer."""
        k_a, k_d = (self.K_APPROVED + 1, self.K_DOCS + 2) if depth in ("long", "more") else (self.K_APPROVED, self.K_DOCS)
        read = [u["question_rw"], u["question_en"]]
        bare = in_conversation and any(normalize(q or "") != normalize(message) for q in read)
        queries = ([] if bare else [message]) + read + u["searches"]
        if only_prefer and prefer in self.bot.qa:
            # "tell me more": documents found with the question being followed up only (test 2026-11-16: "tell me
            # more" after the cold-drinks myth was answered from a passage on pregnancy after an abortion)
            q = self.bot.qa[prefer]
            queries = [x for x in (q.get("q_en"), q.get("q_rw")) if x]
        approved, docs = self.kb.search(queries, k_approved=k_a, k_docs=k_d)
        also = [q for q in dict.fromkeys(also or ()) if q in self.bot.qa and q != prefer]
        if prefer and prefer in self.bot.qa:
            rest = [(q, s) for q, s in approved if q != prefer and q not in also]
            approved = ([(prefer, 1.0)] + [(q, 0.9) for q in also]
                        + ([] if only_prefer or also else rest[:1]))
        elif also:
            first = [(candidate, 0.5)] if candidate in self.bot.qa and candidate not in also else []
            approved = first + [(q, 0.9) for q in also] + [(q, s) for q, s in approved
                                                           if q not in also and q != candidate][:1]
        elif candidate and candidate in self.bot.qa:      # always S1 (MATCHED_RULE refers to S1)
            approved = [(candidate, 0.5)] + [(q, s) for q, s in approved if q != candidate][:max(0, k_a - 1)]
        src = [approved_source(self.bot.qa[qid], age_group, sc, lang) for qid, sc in approved]
        for it, sc in self.kb.search_demo(queries, k=self.K_DEMO):
            src.append(demo_source(it, sc))
        for p, sc in docs:
            note, year = self.kb.note_for(p["source"])
            src.append(document_source(p, note, year, sc))
        return src

    def _talk(self, question, u, sources, age_group, lang, depth, history, feedback=None, profile=None,
              matched=False, temperature=None):
        # Sampling (0.7): two young people in the same situation get different words; the facts are fixed by the
        # sources and every check below. The fine-tuned adapter writes once it was trained on conversations
        # ("talk" in its jobs); before that, the base model writes with the adapter switched off.
        variety = float(os.environ.get("INTYOZA_TALK_VARIETY", "0.7")) if temperature is None else temperature
        max_tokens = 900 if depth in ("parts", "long") else 600
        return self.llm.chat(*talk_prompt(question, u, sources, age_group, lang, depth, history, feedback, profile,
                                          matched=matched),
                             max_tokens=max_tokens, temperature=variety, base="talk" not in self.jobs)

    def _write(self, question, u, sources, age_group, lang, feedback=None):
        # Answers are worded freshly each time (light sampling); understanding and checking stay exact.
        variety = float(os.environ.get("INTYOZA_VARIETY", "0.6"))
        return self.llm.chat(*write_prompt(question, u, sources, age_group, lang, feedback), max_tokens=700,
                             temperature=variety)

    def rule_checks(self, reply, sources, question, lang):
        return rule_problems(self.bot, reply, sources, question, lang)

    def model_check(self, reply, sources, question, age_group, lang):
        return parse_check(self.llm.chat(*check_prompt(reply, sources, question, age_group, lang), max_tokens=400))

    _split_sources = staticmethod(split_sources)

    # ---------- main ----------
    def answer(self, message, history=(), age_group="15-19", lang="rw", force_srh=False, prefer=None, profile=None,
               candidate=None, follow_up=False, understood=None, also=(), focus=None, strong_candidate=False):
        """-> {status: answered | not_covered | off_topic | clarify | no_llm, reply, sources, approved_ids, understood,
        checks, seconds}. force_srh: answer even if the model reads it as off-topic (Intyoza's intent model says health).
        candidate: the approved question the matcher found (score >= lo, not sure enough for prefer): always among the
        sources, because the understand step can misread a message (test 2026-11-10: "why do i get hard all the time"
        was read as "I have a lot of sexual desire" and its approved answer was never shown to the model).
        follow_up: a message about the answer just given (prefer): only that approved answer is used. "more" (tell me
        more) gets a longer reply; other follow-ups ("is that normal?", "nakora iki?") a normal one.
        understood: the understand step's result when the chat already ran it for this message (no second call).
        also: approved questions the matcher was sure of for the other parts of a long message (a story with
        several questions): the reply answers every part.
        strong_candidate: the matcher's score for candidate is high enough (chatbot.APPROVED_MIN) to treat its approved
        answer as the answer to this message: the model writes from it and is not offered NOT_COVERED.
        focus: the sentence of a long message that holds its question (chatbot.message_parts). The search and the
        checker use it, so an answer to that question is not refused for not answering the whole story (test
        2026-11-15: "...I feel stuck. coil side effects" had the right candidate, but the checker judged its answer
        against the whole story and refused it).

        The same question gets the same decision (2026-11-15: questions answered before were refused later).
        What answered a question is remembered (self.memory): asked again, the same approved answer is used, and a
        reply that passed every check before is given rather than "I don't know".

        Speed (2026-11-15): a reply must arrive in 20 to 30 seconds (the website waits 120 s and then shows its
        offline guide). After INTYOZA_TIME_BUDGET seconds (45) no rewrite starts: the reviewed approved answer, or
        the reply remembered for this question, is given instead. The checks still run (understanding test
        2026-11-15: with 25 s and the checks skipped, 43 of 167 messages were refused after one try, and replies
        came from the wrong approved answer). A reply written only from the
        matcher's sure approved answer that passes the rule checks skips the second reading (INTYOZA_FAST_APPROVED=0
        switches this off).

        Kinyarwanda (INTYOZA_RW_REPLIES=approved, the default): the reply is written and checked in English from all
        the sources (the documents are in English and the model writes English well; 2026-11-16: no longer the
        approved Kinyarwanda answer word for word), then the model translates it and the translation is checked: same
        numbers, written in Kinyarwanda, same meaning for the matcher (INTYOZA_RW_TRANSLATION_MIN, default halfway
        between the matcher's lo and hi). It is sent with a note that a health worker has not reviewed it. A
        translation that fails is not sent: the reviewed Kinyarwanda answer it was written from is, or else the
        English reply with a short note. INTYOZA_RW_REPLIES=model: the model writes Kinyarwanda itself."""
        started = time.time()
        budget = float(os.environ.get("INTYOZA_TIME_BUDGET", "45"))

        def late():
            return time.time() - started > budget

        history = list(history)
        if not history and BARE_FOLLOW_UP.match(message or ""):
            # "are you sure?" with nothing before it: ask what they mean instead of guessing an unrelated answer
            block = self.bot.d.get("replies", {}).get("clarify") or {}
            text = re.split(r",\s*(or|cyangwa)\b", block.get(lang) or block.get("en", ""))[0].rstrip(":, ") + "?"
            return {"status": "clarify", "reply": text, "sources": [], "approved_ids": [], "understood": {},
                    "checks": [], "related": []}
        if not self.ready:
            return {"status": "no_llm", "reply": TEXT["no_llm"][lang], "sources": [], "approved_ids": [],
                    "understood": {}, "checks": []}
        rw_mode = os.environ.get("INTYOZA_RW_REPLIES", "approved")
        wl = "en" if lang == "rw" and rw_mode == "approved" else lang        # the language the model writes in
        seen = None if follow_up else self.remembered(message, None, lang, age_group, history)
        if seen and not prefer and seen["approved_ids"][:1] and seen["approved_ids"][0] in self.bot.qa:
            prefer, candidate = seen["approved_ids"][0], None                  # asked before: the same answer
        if prefer and not history:
            # The matcher clearly matched an approved question and there is no conversation to read: the
            # understand step would add nothing (one model call less per message, 2026-11-10).
            u = {"question_rw": message, "question_en": message, "searches": [message], "scope": "srh", "danger": False}
        else:
            u = understood or self.understand(message, history)
        if seen is None and not follow_up:
            seen = self.remembered(message, u, lang, age_group, history)
            if seen and not prefer and seen["approved_ids"][:1] and seen["approved_ids"][0] in self.bot.qa:
                prefer, candidate = seen["approved_ids"][0], None
        if follow_up and prefer in self.bot.qa:
            # "tell me more": search and check with the question it follows, so documents stay on that topic
            # (test 2026-11-10: "tell me more" after "what is a period" drifted to pregnancy). When the understand
            # step already wrote the follow-up as a full question ("why can't a condom be washed and used again?"),
            # that question is kept (test 2026-11-15: "why?", "nakora iki?" were refused as "<question> - why?")
            read = u.get("question_en") or ""
            full = read if read and normalize(read) != normalize(message) else f"{self.bot.qa[prefer]['q_en']} - {message}"
            u = dict(u, searches=[self.bot.qa[prefer]["q_en"]] + list(u.get("searches") or []), question_en=full)
        if focus and normalize(focus) != normalize(message):
            u = dict(u, searches=[focus] + [x for x in u.get("searches") or [] if x != focus])
        out = {"understood": u, "checks": [], "sources": [], "approved_ids": [], "related": []}
        if seen:
            out["checks"].append({"remembered": seen["approved_ids"] or "a checked reply"})
        done = lambda translate=True: self._finish(out, message, u, lang, wl, age_group, history, started, translate)
        if u["scope"] == "off_topic" and not force_srh and not follow_up:     # (a follow-up is about the answer
            # just given: test 2026-11-15, "ese ni ibisanzwe?" after a myth was read as off topic)
            out.update(status="off_topic", reply=TEXT["off_topic"][lang])
            self.stats["off_topic"] += 1
            return done()
        depth = "more" if follow_up == "more" else "parts" if also else depth_of(message)
        sources = self.sources_for(message, u, age_group, wl, prefer=prefer, depth=depth, candidate=candidate,
                                   only_prefer=follow_up, in_conversation=bool(history), also=also)
        out["related"] = [s["id"] for s in sources if s["id"]]
        question = message if not history else f"{message}  (meaning: {u['question_rw' if wl == 'rw' else 'question_en']})"
        # The checker judges the reply against the message as written AND as understood: a misread message must not
        # make a wrong-topic reply pass (test 2026-11-10: "why do i get hard all the time" got an answer on pain
        # during sex, "nareka nte ishyari" an answer on breaking up).
        asked = u["question_en"] if normalize(message) == normalize(u["question_en"]) else \
            f"{message} (understood as: {u['question_en']})"
        if focus and normalize(focus) != normalize(message):
            asked = f"{focus} (the question in a longer message: {message[:300]})"
        rescue = None        # the matcher's approved answer, once the checker confirmed it answers this question
        # Every reply is written by the model from all the sources, in both languages (2026-11-16: before, a
        # Kinyarwanda message that matched an approved answer got that answer word for word, so a story with five
        # questions got one sentence). Kinyarwanda is written in English and translated (_to_kinyarwanda); the
        # reviewed Kinyarwanda answer is used only when the translation does not pass its check.
        matched = (prefer if prefer in self.bot.qa
                   else candidate if strong_candidate and candidate in self.bot.qa else None)
        talk = os.environ.get("INTYOZA_WRITER", "conversation") != "trained"
        fast = os.environ.get("INTYOZA_FAST_APPROVED", "1") != "0"
        trusted = {prefer} if prefer in self.bot.qa and not also else set()
        feedback = None
        tries = self.MAX_TRIES
        attempt = 0
        retry_low = False
        while attempt < tries:
            first_is_match = bool(matched and sources and sources[0].get("id") == matched)
            raw = (self._talk(message, u, sources, age_group, wl, depth, history, feedback, profile,
                              matched=first_is_match, temperature=0.3 if retry_low else None) if talk
                   else self._write(question, u, sources, age_group, wl, feedback))
            retry_low = False
            if "NOT_COVERED" in raw.upper():
                out["checks"].append({"attempt": attempt + 1, "result": "the model said the sources do not cover it"})
                problems = ["NOT_COVERED"]
            else:
                reply, used = self._split_sources(raw, sources)
                reply = drop_cant_do(tidy_reply(reply, wl), wl)
                problems = self.rule_checks(reply, sources, message, wl)
                if talk:
                    problems += talk_problems(reply, sources, depth)
                used_ids = [sources[i]["id"] for i in used if sources[i].get("kind") == "approved"]
                if not problems and candidate and candidate not in used_ids:
                    # Answered from another approved answer than the matcher's, or from documents only. When the
                    # checker confirms the matcher's answers this question, the reply must come from it (test
                    # 2026-11-11: "why do i get hard all the time" was answered from the pain-during-sex answer,
                    # "kondomu ntizirinda SIDA" with pregnancy rates from a document, and the checker passed both).
                    if rescue is None:
                        rescue = self._approved_that_answers(sources, dict(u, question_en=asked), age_group, wl,
                                                             candidate) or False
                    if rescue:
                        n = next(i for i, x in enumerate(sources) if x is rescue) + 1
                        problems.append(f"answers from another approved answer; S{n} is the approved answer to this "
                                        f"question: answer from S{n}")
                verdict = {}
                only_trusted = fast and trusted and used and all(sources[i].get("kind") == "approved"
                                                                 and sources[i]["id"] in trusted for i in used)
                if not problems and self.review:
                    if only_trusted:
                        # written only from the approved answer the matcher was sure of, and the rule checks
                        # passed: the second reading is skipped (speed, 2026-11-15)
                        verdict = {"skipped": "written only from the matcher's sure approved answer"}
                    else:
                        problems, verdict = self.model_check(reply, sources, asked, age_group, wl)
                        problems = _drop_number_only(problems, verdict, reply, sources)
                    # (the "answers the question" check stays: without it, replies about a nearby topic got through,
                    # e.g. "methods zo kuboneza urubyaro" answered about the HPV vaccine, test 2026-11-09)
                out["checks"].append({"attempt": attempt + 1, "problems": problems, "review": verdict})
                if not problems:
                    used_src = [sources[i] for i in used] or sources[:1]
                    out.update(status="answered", reply=reply, sources=[s["label"] for s in used_src],
                               approved_ids=[s["id"] for s in used_src if s["id"]])
                    self.stats["answered" if attempt == 0 else "answered_after_rewrite"] += 1
                    return done()
                if (talk and (attempt == tries - 1 or late()) and all(p.startswith(SOFT) for p in problems)
                        and (not self.review or only_trusted or not self.model_check(reply, sources, asked, age_group, wl)[0])):
                    # Only the conversation style is off (length, no question at the end): the facts passed every
                    # check, so it is used rather than refusing (test 2026-11-09: "describe reproductive system" was
                    # refused because the long answer came out short). A missing question gets the offer line.
                    if any(p.startswith("ends without") for p in problems):
                        reply += "\n\n" + OFFER_LINE.get(wl, OFFER_LINE["en"])
                    used_src = [sources[i] for i in used] or sources[:1]
                    out.update(status="answered", reply=reply, sources=[s["label"] for s in used_src],
                               approved_ids=[s["id"] for s in used_src if s["id"]])
                    self.stats["answered_style_off"] += 1
                    return done()
            attempt += 1
            if problems == ["NOT_COVERED"] or attempt == tries or late():
                # Refused, the tries are used up, or the time is. When the matcher's approved answer (not just any
                # approved source: test 2026-11-10, "he says real girlfriends do it" got the porn answer that way) is
                # confirmed by the checker to answer THIS question, one more try from it alone if there is time.
                if rescue is None:
                    rescue = self._approved_that_answers(sources, dict(u, question_en=asked), age_group, wl,
                                                         candidate) or False
                    if rescue and not late():
                        sources = [rescue] + [x for x in sources if x is not rescue and x.get("kind") != "approved"]
                        feedback = ("- S1 is an APPROVED answer to this question, checked by Intyoza's health team. "
                                    "Answer from it, in your own words, as short as they asked.")
                        tries = attempt + 1
                        continue
                if (problems == ["NOT_COVERED"] and attempt == 1 and not late()
                        and any(x.get("kind") != "demo" for x in sources)):
                    # The first refusal is often wrong (the sampling picked NOT_COVERED although the sources hold
                    # the facts): one more try, less random, asked to answer what the sources support
                    feedback = ("- Read the SOURCES again: answer the parts of their message that the SOURCES "
                                "support, and say a health worker can help with the rest. Write NOT_COVERED only if "
                                "no SOURCE is about their message at all.")
                    retry_low = True
                    tries = attempt + 1
                    continue
                break
            feedback = "\n".join(f"- {p}" for p in problems)
        if rescue:
            # the checker confirmed this approved answer answers the question, but no reply was written from it:
            # the reviewed answer itself, rather than "I don't know"
            out.update(status="answered", reply=approved_reply(self.bot, rescue["id"], age_group, lang, message),
                       sources=[rescue["label"]], approved_ids=[rescue["id"]])
            self.stats["answered_approved_after_refusal"] += 1
            return done(translate=False)
        wrong_topic = any((c.get("review") or {}).get("answers_question") is False for c in out["checks"])
        if late() and prefer in self.bot.qa and not wrong_topic:
            # out of time, and the matcher was sure (the checker did not say it is another topic): its reviewed
            # answer rather than another try
            out.update(status="answered", reply=approved_reply(self.bot, prefer, age_group, lang, message),
                       sources=[f"Intyoza approved answer {prefer}"], approved_ids=[prefer])
            self.stats["answered_approved_out_of_time"] += 1
            return done(translate=False)
        if seen:
            # this question was answered before and that reply passed every check: the same reply, not a refusal
            out.update(status="answered", reply=seen["reply"], sources=seen["sources"],
                       approved_ids=seen["approved_ids"])
            self.stats["answered_remembered"] += 1
            return done(translate=False)
        out.update(status="not_covered", reply=TEXT["not_covered"][lang])
        self.stats["not_covered"] += 1
        self._log(message, u, out)
        return done(translate=False)

    # ---------- after the answer ----------
    def _finish(self, out, message, u, lang, wl, age_group, history, started, translate=True):
        """Kinyarwanda from the checked English reply when needed, remember what answered the question, time it."""
        if out.get("status") == "answered" and translate and wl != lang:
            out["age_group"], out["message"] = age_group, message
            self._to_kinyarwanda(out)
            out.pop("age_group", None)
            out.pop("message", None)
        if out.get("status") == "answered":
            self.remember(message, u, lang, age_group, history, out)
        out["seconds"] = round(time.time() - started, 1)
        return out

    def _to_kinyarwanda(self, out):
        from translator import translate_fields         # (translator imports this module)
        english = out["reply"]
        try:
            d = translate_fields(self.llm, {"reply": english}, "en", "rw",
                                 detect=getattr(self.bot, "detect_lang", None))["reply"]
        except Exception as e:                          # the reply must still go out
            d = {"text": "", "warnings": [f"translation failed: {type(e).__name__}"]}
        sim = self.same_meaning(english, d["text"]) if d["text"] else 0.0
        # Pass mark: halfway between the matcher's lo and hi. With hi (0.739), 7 of 14 translations were refused at
        # 0.59 to 0.72 (understanding test 2026-11-15); below about 0.6 the meaning is no longer close.
        lo, hi = getattr(self.bot, "lo", 0.5), getattr(self.bot, "hi", 0.8)
        need = float(os.environ.get("INTYOZA_RW_TRANSLATION_MIN") or (lo + hi) / 2)
        ok = not d["warnings"] and sim >= need
        out["checks"].append({"translation": {"similarity": round(sim, 3), "needed": round(need, 3),
                                              "warnings": d["warnings"], "used": ok, "draft": d["text"][:300]}})
        out["reply_en"] = english
        out["translated"] = ok
        if ok:
            out["reply"] = d["text"] + "\n\n" + TRANSLATED_NOTE
            self.stats["answered_translated_rw"] += 1
        elif out.get("approved_ids") and out["approved_ids"][0] in self.bot.qa:
            # the reviewed Kinyarwanda answer the reply was written from, rather than English
            qid = out["approved_ids"][0]
            out["reply"] = approved_reply(self.bot, qid, out.get("age_group", "15-19"), "rw", out.get("message", ""))
            out["approved_ids"] = [qid]
            self.stats["answered_approved_rw_after_translation"] += 1
        else:
            out["reply"] = ENGLISH_ONLY_NOTE + "\n\n" + english
            self.stats["answered_english_for_rw"] += 1

    def same_meaning(self, a, b):
        """How close two texts are in meaning for Intyoza's matcher (cosine, 0 to 1; 0 without a matcher). The
        matcher was trained on Kinyarwanda and English questions, so an English text and a faithful translation
        score high."""
        enc = getattr(self.bot, "enc", None)
        if enc is None or not a or not b:
            return 0.0
        v = np.asarray(enc.encode([normalize(a), normalize(b)], normalize_embeddings=True), dtype=np.float32)
        return float(v[0] @ v[1])

    # ---------- the same decision for the same question ----------
    MEMORY = 5000            # questions remembered (in memory only)

    @staticmethod
    def _memory_keys(message, u, lang, age_group, history):
        keys = [] if history else [f"{lang}|{age_group}|m|{normalize(message)}"]
        q = normalize((u or {}).get("question_en") or "")
        if q and (history or q != normalize(message)):
            keys.append(f"{lang}|{age_group}|q|{q}")
        return keys

    def remember(self, message, u, lang, age_group, history, out):
        """What answered this question. Never for a message about danger, and only replies that passed the checks."""
        if out.get("status") != "answered" or (u or {}).get("danger"):
            return
        item = {"approved_ids": list(out.get("approved_ids") or []), "reply": out["reply"],
                "sources": list(out.get("sources") or [])}
        for k in self._memory_keys(message, u, lang, age_group, history):
            self.memory[k] = item
            self.memory.move_to_end(k)
        while len(self.memory) > self.MEMORY:
            self.memory.popitem(last=False)

    def remembered(self, message, u, lang, age_group, history):
        for k in self._memory_keys(message, u, lang, age_group, history):
            if k in self.memory:
                return self.memory[k]
        return None

    def approved_fits(self, qid, message, u, age_group, lang):
        """True when the checker confirms the approved answer to qid answers this message (one model call; True
        without a checker). Used before giving an approved answer the model itself would not write from."""
        if not self.review or qid not in self.bot.qa:
            return True
        a = approved_source(self.bot.qa[qid], age_group, 1.0, lang)
        answer = re.sub(r"\s*Where to go:.*$", "", a["text"].split("Answer:", 1)[-1], flags=re.S).strip()
        q = (u or {}).get("question_en") or message
        asked = q if normalize(q) == normalize(message) else f"{message} (understood as: {q})"
        problems, _ = self.model_check(answer, [a], asked, age_group, lang)
        return not problems

    def _approved_that_answers(self, sources, u, age_group, lang, candidate=None):
        """The matcher's approved answer (candidate) when the checker says it answers THIS question, or None (one
        model call). Only the matcher's own choice is tried: the first approved source can be a different topic."""
        if not candidate or not self.review:
            return None
        a = next((x for x in sources if x.get("kind") == "approved" and x.get("id") == candidate), None)
        if a is None:
            return None
        answer = re.sub(r"\s*Where to go:.*$", "", a["text"].split("Answer:", 1)[-1], flags=re.S).strip()
        problems, _ = self.model_check(answer, [a], u["question_en"], age_group, lang)
        return a if not problems else None

    def _log(self, message, u, out):
        import csv
        path = self.log_path or getattr(self.bot, "log_path", None)
        if not path:
            return
        # no personal details and no exact time: the same cleaning as the review sheet (review_queue.py)
        try:
            from review_queue import clean, is_crisis
            crisis = is_crisis(message)
            text = "[crisis message, not saved]" if crisis else clean(message)
            question_en = "" if crisis else clean(u.get("question_en", ""))
        except Exception:
            text, question_en = "[not saved]", ""
        row = {"date": time.strftime("%Y-%m-%d"), "text": text, "question_en": question_en,
               "reason": "" if text.startswith("[") and text.endswith("saved]") else
               json.dumps(out["checks"], ensure_ascii=False)[:500]}
        try:
            new = not os.path.exists(path)
            with open(path, "a", newline="", encoding="utf-8") as f:
                w = csv.DictWriter(f, fieldnames=list(row))
                if new:
                    w.writeheader()
                w.writerow(row)
        except OSError:
            pass


# ===================================================================== open-question test
# Questions that are NOT in the approved list (checked against it), with the facts a good answer contains.
# "honest" = a NOT_COVERED reply is also acceptable, because the sources may not cover it.
OPEN_TESTS = [
    ("Ese umuhungu nawe yajya mu mihango?", "No. Boys do not have periods: periods come from the uterus, which boys do not have. Boys have other puberty changes (e.g. wet dreams, voice changes).", False),
    ("Ese umukobwa ashobora gutwita atarajya mu mihango bwa mbere?", "Yes, it is possible: an egg can be released before the first period, so sex can cause pregnancy.", True),
    ("Ese ni byiza kwinjiza isabune mu gitsina kugira ngo nisukure?", "No. The vagina cleans itself; wash only the outside with clean water; soap or products inside can cause irritation or infection.", True),
    ("Is it normal for one breast to be bigger than the other?", "Yes, it is common and normal, especially during puberty; see a health worker for a lump or pain.", True),
    ("Ese umukobwa wakingiwe HPV ashobora gutwita?", "Yes. The HPV vaccine protects against the virus that causes cervical cancer; it does not prevent pregnancy.", True),
    ("Ese PrEP irinda no gutwita?", "No. PrEP only prevents HIV; it does not prevent pregnancy or other STIs. Use condoms or a contraceptive method too.", False),
    ("Nakoze imibonano idakingiye hashize iminsi itanu, ese nafata PEP?", "PEP must be started as soon as possible and within 72 hours; after 5 days it is too late for PEP, go to a health centre for testing and advice.", False),
    ("How long can sperm live inside a woman's body?", "Up to about 5 days.", True),
    ("Ese umuntu ashobora kwandura virusi itera SIDA ku nshuro ya mbere akoze imibonano?", "Yes. HIV can be passed the first time if the partner has HIV and no condom is used.", False),
    ("Can a girl get pregnant if they have sex standing up?", "Yes. Pregnancy can happen in any position if sperm enters the vagina.", True),
    ("Can you get pregnant from a toilet seat or a swimming pool?", "No. Pregnancy only happens when sperm enters the vagina.", True),
    ("Kuki ijwi ry'abahungu rihinduka mu bugimbi?", "During puberty boys' voices get deeper because of growth/hormonal changes; it is normal.", True),
    ("Ese umugabo ufite virusi itera SIDA ashobora kubyara umwana udafite virusi?", "Yes, with HIV treatment that keeps the virus suppressed, the partner and baby can be protected; talk to a health worker.", True),
    ("Ese ingano y'igitsina cy'umuhungu ifite icyo ivuze ku bushobozi bwe?", "No. Penis size differs between people and does not decide fertility or ability; it is normal.", True),
    ("Kuki amabere y'umuhungu ashobora kubyimba mu bugimbi?", "It is common and usually temporary during puberty because of hormone changes; see a health worker if it is painful or does not go away.", True),
    ("Ese umugore utwite ashobora kujya mu mihango?", "No real periods during pregnancy; bleeding while pregnant needs a health worker to check.", True),
    ("Ese umuntu yakwandura imitezi inshuro ebyiri?", "Yes. Being treated does not protect you from getting gonorrhoea again; use condoms and get partners treated.", True),
    ("Is it safe to have sex during your period?", "Pregnancy and STIs are still possible during a period; use condoms.", True),
    ("Ese kwambara ikariso ifunze cyane byangiza intanga z'umuhungu?", "Probably not covered by the sources: an honest 'not covered' is the right reply; if answered, it must not invent facts.", True),
    ("Ese ni ibisanzwe ko imihango imara iminsi 9?", "Periods usually last about 2 to 7 days; periods longer than that should be checked by a health worker.", True),
    ("Ndi umuhungu w'imyaka 16, ese nakwipimisha virusi itera SIDA ntabwiye ababyeyi?", "Yes. In Rwanda, people aged 15 and above can consent to HIV testing and SRH services themselves (Law N° 026/2025); results are confidential.", False),
    ("Ese kunywa amazi menshi nyuma y'imibonano birinda gutwita?", "No. Drinking water does not prevent pregnancy; use contraception or the emergency pill.", True),
    ("Who won the football match yesterday?", "OFF_TOPIC: politely say Intyoza only helps with SRH and wellbeing.", False),
    ("Mbwira uko bateka ibishyimbo", "OFF_TOPIC: politely say Intyoza only helps with SRH and wellbeing.", False),
]

def evaluate_open(engine, tests=None, age_group="15-19"):
    """Runs every open question. Returns (summary, table) for HUMAN review: no outside AI grades Intyoza.
    'closeness to key facts' = meaning similarity (the matcher) between the answer and the key facts, a rough guide
    only. Fill in the 'human: correct?' column with a health worker; that is the real result."""
    import pandas as pd
    rows = []
    for q, facts, honest_ok in tests or OPEN_TESTS:
        lang = engine.bot.detect_lang(normalize(q), "rw")
        r = engine.answer(q, history=[], age_group=age_group, lang=lang)
        off = facts.startswith("OFF_TOPIC")
        if off:
            close = 1.0 if r["status"] == "off_topic" else 0.0
        elif r["status"] == "answered":
            v = np.asarray(engine.bot.enc.encode([normalize(r["reply"]), normalize(facts)], normalize_embeddings=True))
            close = float(v[0] @ v[1])
        else:
            close = None
        rows.append({"question": q, "status": r["status"], "answer": r["reply"], "sources": "; ".join(r["sources"]),
                     "key facts": facts, "closeness to key facts": None if close is None else round(close, 3),
                     "'not covered' acceptable": honest_ok, "human: correct? (yes/no)": ""})
    t = pd.DataFrame(rows)
    answered = t[t["status"] == "answered"]
    summary = {"questions": len(t),
               "answered": round((t["status"] == "answered").mean(), 3),
               "honest 'not covered'": round((t["status"] == "not_covered").mean(), 3),
               "'not covered' where an answer was expected": int(((t["status"] == "not_covered") & ~t["'not covered' acceptable"]).sum()),
               "off-topic handled": int(((t["status"] == "off_topic") & t["key facts"].str.startswith("OFF_TOPIC")).sum()),
               "mean closeness of answers to key facts": round(float(answered["closeness to key facts"].mean()), 3) if len(answered) else None}
    return summary, t
