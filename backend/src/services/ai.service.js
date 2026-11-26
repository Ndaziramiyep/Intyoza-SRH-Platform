import { prisma } from '../lib/db.js';
import { aiClient } from '../lib/ai/index.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A guest's conversation is not saved, so the app sends its last messages with each question.
 * Only the last 6, as user or assistant text of at most 1000 characters.
 */
export function guestTurns(history) {
  if (!Array.isArray(history)) return [];
  return history
    .filter((h) => h && typeof h.content === 'string' && h.content.trim())
    .slice(-6)
    .map((h) => ({ role: h.role === 'user' ? 'user' : 'assistant', content: h.content.slice(0, 1000) }));
}

export async function processChatMessage({ user, sessionId, message, language, suggestion = false, history: guestHistory = [] }) {
  // 1. GUEST MODE (No user)
  if (!user) {
    try {
      const aiResponse = await aiClient.generate({
        userId: 'guest',
        conversationId: sessionId || 'guest-session',
        language: language || 'EN',
        history: guestTurns(guestHistory),
        message,
        suggestion,
        profile: {},
      });

      return {
        sessionId: sessionId || null,
        reply: aiResponse.reply,
        escalate: aiResponse.escalate,
        escalateReason: aiResponse.escalateReason || null,
        sources: aiResponse.sources || [],
        type: aiResponse.type ?? null,
        title: aiResponse.title ?? null,
        topic: aiResponse.topic ?? null,
        suggestions: aiResponse.suggestions ?? [],
        disclaimer: aiResponse.disclaimer ?? null,
        bestGuess: aiResponse.bestGuess ?? false,
        confidence: aiResponse.confidence ?? null,
        isGuest: true,
      };
    } catch (error) {
      console.error("GUEST AI ERROR:", error.message);
      return {
        sessionId: null,
        reply: "I'm currently offline. Please try again later.",
        escalate: false,
        isGuest: true,
      };
    }
  }

  // 2. AUTHENTICATED MODE
  let session;
  if (sessionId) {
    session = UUID.test(String(sessionId))
      ? await prisma.aIChatSession.findUnique({
          where: { id: sessionId, userId: user.id },
        })
      : null;

    if (!session) {
      const err = new Error('Chat session not found');
      err.status = 404;
      err.code = 'SESSION_NOT_FOUND';
      throw err;
    }
  } else {
    session = await prisma.aIChatSession.create({
      data: { userId: user.id, language: language || 'EN' },
    });
  }

  const pastMessages = await prisma.aIChatMessage.findMany({
    where: { sessionId: session.id },
    orderBy: { createdAt: 'desc' },
    take: 10,
  });

  const history = pastMessages
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((m) => ({ role: m.role.toLowerCase(), content: m.content }));

  await prisma.aIChatMessage.create({
    data: { sessionId: session.id, role: 'USER', content: message },
  });

  const profile = {
    gender: user.gender?.toLowerCase(),
    district: user.district,
    language: user.language?.toLowerCase(),
  };

  try {
    const aiResponse = await aiClient.generate({
      userId: user.id,
      conversationId: session.id,
      language: session.language,
      history,
      message,
      suggestion,
      profile,
      ageBand: user.ageBand,
    });

    const savedReply = await prisma.aIChatMessage.create({
      data: {
        sessionId: session.id,
        role: 'ASSISTANT',
        content: aiResponse.reply,
        escalate: aiResponse.escalate,
      },
    });

    return {
      sessionId: session.id,
      reply: savedReply.content,
      escalate: savedReply.escalate,
      escalateReason: aiResponse.escalateReason || null,
      sources: aiResponse.sources || [],
      type: aiResponse.type ?? null,
      title: aiResponse.title ?? null,
      topic: aiResponse.topic ?? null,
      suggestions: aiResponse.suggestions ?? [],
      disclaimer: aiResponse.disclaimer ?? null,
      bestGuess: aiResponse.bestGuess ?? false,
      confidence: aiResponse.confidence ?? null,
      isGuest: false,
    };
  } catch (error) {
    // CATCH THE AI ERROR
    console.error("AUTHENTICATED AI ERROR:", error.message);
    
    const errorReply = "I'm having trouble connecting to my knowledge base right now. Your message has been saved, please try again in a moment.";
    
    await prisma.aIChatMessage.create({
      data: {
        sessionId: session.id,
        role: 'ASSISTANT',
        content: errorReply,
        escalate: false,
      },
    });

    return {
      sessionId: session.id,
      reply: errorReply,
      escalate: false,
      escalateReason: null,
      sources: [],
      type: 'system_error',
      isGuest: false,
    };
  }
}