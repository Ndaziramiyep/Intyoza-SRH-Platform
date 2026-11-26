import ChatScreen from '../chat'

// The Ask tab is the chat itself, so the tab bar stays at the bottom. Past chats are in the chat's
// side drawer. (/chat still opens the same chat full screen, for links from elsewhere.)
export default function AskTab() {
  return <ChatScreen inTab />
}
