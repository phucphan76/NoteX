import { useState, useEffect, useRef} from 'react';
import './App.css';

// Định nghĩa tên các trang
const PAGE_CHAT = 'chat';
const PAGE_MINDMAP = 'mindmap';
const PAGE_RECORD = 'record';

function App() {
  // --- STATE QUẢN LÝ TRANG ---
  const [activePage, setActivePage] = useState(PAGE_CHAT);

  // --- STATE QUẢN LÝ CHAT (Giữ nguyên logic cũ) ---
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState([]);
  const [chatList, setChatList] = useState([]); 
  const [activeChatId, setActiveChatId] = useState(null); 
  const [loading, setLoading] = useState(false);
  
  const chatEndRef = useRef(null);

  // 1. Tải danh sách chat khi mở app
  useEffect(() => {
    fetchChats();
  }, []);

  const fetchChats = async () => {
    try {
      const res = await fetch('http://localhost:5000/api/chats');
      const data = await res.json();
      setChatList(data);
    } catch (error) { console.error("Lỗi tải danh sách:", error); }
  };

  const loadChat = async (id) => {
    setActiveChatId(id);
    setLoading(true);
    try {
      const res = await fetch(`http://localhost:5000/api/chats/${id}`);
      const data = await res.json();
      setMessages(data.messages);
    } catch (error) { console.error("Lỗi tải tin nhắn:", error); } 
    finally { setLoading(false); }
  };

  const startNewChat = () => {
    setActiveChatId(null);
    setMessages([]);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!input.trim()) return;

    const userMsg = { sender: 'user', text: input };
    setMessages(prev => [...prev, userMsg]); 
    setInput('');
    setLoading(true);

    try {
      const res = await fetch('http://localhost:5000/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: userMsg.text, chatId: activeChatId }),
      });
      const data = await res.json();

      if (data.success) {
        setMessages(prev => [...prev, { sender: 'ai', text: data.response }]);
        if (!activeChatId) {
            setActiveChatId(data.chatId);
            fetchChats(); 
        }
      }
    } catch (error) { console.error("Lỗi gửi tin:", error); } 
    finally { setLoading(false); }
  };

  // Tự động cuộn xuống cuối
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // --- HÀM RENDER NỘI DUNG THEO TRANG ---
  const renderContent = () => {
    switch (activePage) {
        case PAGE_CHAT:
            return (
                <div className="chat-layout">
                    {/* SIDEBAR TRONG (Danh sách chat) */}
                    <aside className="chat-sidebar">
                        <button className="new-chat-btn" onClick={startNewChat}>
                            + Chat Mới
                        </button>
                        <div className="chat-list">
                            <p className="sidebar-label">Lịch sử</p>
                            {chatList.map(chat => (
                                <div 
                                    key={chat._id} 
                                    className={`chat-item ${activeChatId === chat._id ? 'active' : ''}`}
                                    onClick={() => loadChat(chat._id)}
                                >
                                    <span className="chat-title">{chat.title}</span>
                                </div>
                            ))}
                        </div>
                    </aside>

                    {/* MAIN CHAT WINDOW */}
                    <section className="chat-main-window">
                        <div className="chat-header">
                            {activeChatId ? 'Đang trò chuyện' : 'Bắt đầu cuộc trò chuyện mới'}
                        </div>
                        
                        <div className="messages-container">
                            {messages.length === 0 && !loading && (
                                <div className="welcome-screen">
                                    <h2>Xin chào!</h2>
                                    <p>Tôi có thể giúp gì cho bạn?</p>
                                </div>
                            )}
                            {messages.map((msg, idx) => (
                                <div key={idx} className={`message-row ${msg.sender}`}>
                                    <div className={`avatar ${msg.sender}`}>
                                        {msg.sender === 'user' ? 'B' : '🤖'}
                                    </div>
                                    <div className="message-bubble">{msg.text}</div>
                                </div>
                            ))}
                            {loading && <div className="loading-indicator">...</div>}
                            <div ref={chatEndRef} />
                        </div>

                        <div className="input-area">
                            <form onSubmit={handleSubmit}>
                                <input 
                                    type="text" value={input}
                                    onChange={(e) => setInput(e.target.value)}
                                    placeholder="Nhập tin nhắn..." disabled={loading}
                                />
                                <button type="submit">➤</button>
                            </form>
                        </div>
                    </section>
                </div>
            );
        
        case PAGE_MINDMAP:
            return <div className="placeholder-page"><h2>🧠 Mindmap</h2><p>Chức năng vẽ sơ đồ tư duy đang phát triển...</p></div>;
        
        case PAGE_RECORD:
            return <div className="placeholder-page"><h2>🎙️ Record</h2><p>Chức năng ghi âm đang phát triển...</p></div>;
            
        default:
            return null;
    }
  };

  return (
    <div className="app-container">
      {/* THANH ĐIỀU HƯỚNG DỌC (Global Navigation) */}
      <nav className="global-nav">
        <div 
            className={`nav-item ${activePage === PAGE_CHAT ? 'active' : ''}`}
            onClick={() => setActivePage(PAGE_CHAT)}
            title="Chat"
        >
            💬
        </div>
        <div 
            className={`nav-item ${activePage === PAGE_MINDMAP ? 'active' : ''}`}
            onClick={() => setActivePage(PAGE_MINDMAP)}
            title="Mindmap"
        >
            🧠
        </div>
        <div 
            className={`nav-item ${activePage === PAGE_RECORD ? 'active' : ''}`}
            onClick={() => setActivePage(PAGE_RECORD)}
            title="Record"
        >
            🎙️
        </div>
      </nav>

      {/* KHU VỰC NỘI DUNG CHÍNH */}
      <main className="main-content-area">
        {renderContent()}
      </main>
    </div>
  );
}

export default App;