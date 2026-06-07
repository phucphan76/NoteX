import { useState, useEffect, useRef} from 'react';
import ReactFlow, { Background, Controls, MiniMap } from 'reactflow';
import 'reactflow/dist/style.css';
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
  
  // --- STATE QUẢN LÝ AUDIO NOTES ---
  const [audioFile, setAudioFile] = useState(null);
  const [audioNotes, setAudioNotes] = useState([]);
  const [activeNoteId, setActiveNoteId] = useState(null);
  const [currentNote, setCurrentNote] = useState(null);
  const [uploadLoading, setUploadLoading] = useState(false);
  const [mindMapNodes, setMindMapNodes] = useState([]);
  const [mindMapEdges, setMindMapEdges] = useState([]);
  const [showSummary, setShowSummary] = useState(true);
  
  const chatEndRef = useRef(null);
  const fileInputRef = useRef(null);

  // Tải danh sách chat khi mở app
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

  // --- CÁC CHỨC NĂNG GHI CHÚ ÂM THANH ---
  
  // Tải danh sách ghi chú âm thanh
  const fetchAudioNotes = async () => {
    try {
      const res = await fetch('http://localhost:5000/api/audio/notes');
      const data = await res.json();
      setAudioNotes(data);
    } catch (error) {
      console.error("Error loading audio notes:", error);
    }
  };

  // Tải ghi chú âm thanh cụ thể
  const loadAudioNote = async (id) => {
    setActiveNoteId(id);
    setLoading(true);
    try {
      const res = await fetch(`http://localhost:5000/api/audio/notes/${id}`);
      const data = await res.json();
      setCurrentNote(data);
      
      // Tạo hiển thị sơ đồ tư duy
      if (data.mindMap) {
        generateMindMapVisualization(data.mindMap);
      }
    } catch (error) {
      console.error("Error loading note:", error);
    } finally {
      setLoading(false);
    }
  };

  // Xử lý chọn tệp
  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      setAudioFile(e.target.files[0]);
    }
  };

  // Tải lên và xử lý tệp âm thanh
  const handleAudioUpload = async () => {
    if (!audioFile) {
      alert('Please select an audio file first!');
      return;
    }

    setUploadLoading(true);
    const formData = new FormData();
    formData.append('audio', audioFile);
    formData.append('title', audioFile.name);

    try {
      const res = await fetch('http://localhost:5000/api/audio/upload', {
        method: 'POST',
        body: formData,
      });

      const data = await res.json();

      if (data.success) {
        alert('Audio processed successfully!');
        setCurrentNote({
          _id: data.noteId,
          transcription: data.transcription,
          summary: data.summary,
          mindMap: data.mindMap
        });
        setActiveNoteId(data.noteId);
        fetchAudioNotes();
        setAudioFile(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
        
        // Tạo hiển thị sơ đồ tư duy
        if (data.mindMap) {
          generateMindMapVisualization(data.mindMap);
        }
      } else {
        alert('Error processing audio: ' + (data.error || 'Unknown error'));
      }
    } catch (error) {
      console.error("Error uploading audio:", error);
      alert('Error uploading audio file');
    } finally {
      setUploadLoading(false);
    }
  };

  // Xóa ghi chú âm thanh
  const deleteAudioNote = async (id) => {
    if (!confirm('Are you sure you want to delete this note?')) return;
    
    try {
      await fetch(`http://localhost:5000/api/audio/notes/${id}`, {
        method: 'DELETE',
      });
      fetchAudioNotes();
      if (activeNoteId === id) {
        setActiveNoteId(null);
        setCurrentNote(null);
      }
    } catch (error) {
      console.error("Error deleting note:", error);
    }
  };

  // Tạo hiển thị sơ đồ tư duy từ dữ liệu
  const generateMindMapVisualization = (mindMapData) => {
    if (!mindMapData) return;

    const nodes = [];
    const edges = [];

    // Nút trung tâm
    nodes.push({
      id: 'central',
      data: { label: mindMapData.central },
      position: { x: 400, y: 200 },
      style: {
        background: '#6366f1',
        color: 'white',
        border: '2px solid #4f46e5',
        borderRadius: '10px',
        padding: '15px',
        fontSize: '16px',
        fontWeight: 'bold',
      },
    });

    // Các nút nhánh
    const angleStep = (2 * Math.PI) / mindMapData.branches.length;
    const radius = 250;

    mindMapData.branches.forEach((branch, i) => {
      const angle = i * angleStep;
      const branchX = 400 + radius * Math.cos(angle);
      const branchY = 200 + radius * Math.sin(angle);

      const branchId = `branch-${i}`;
      
      nodes.push({
        id: branchId,
        data: { label: branch.title },
        position: { x: branchX, y: branchY },
        style: {
          background: '#8b5cf6',
          color: 'white',
          border: '2px solid #7c3aed',
          borderRadius: '8px',
          padding: '10px',
          fontSize: '14px',
        },
      });

      edges.push({
        id: `edge-central-${branchId}`,
        source: 'central',
        target: branchId,
        animated: true,
        style: { stroke: '#6366f1' },
      });

      // Các nút con
      if (branch.children && branch.children.length > 0) {
        branch.children.forEach((child, j) => {
          const childAngle = angle + (j - branch.children.length / 2) * 0.3;
          const childRadius = radius + 150;
          const childX = 400 + childRadius * Math.cos(childAngle);
          const childY = 200 + childRadius * Math.sin(childAngle);

          const childId = `child-${i}-${j}`;

          nodes.push({
            id: childId,
            data: { label: child },
            position: { x: childX, y: childY },
            style: {
              background: '#a78bfa',
              color: 'white',
              border: '1px solid #8b5cf6',
              borderRadius: '6px',
              padding: '8px',
              fontSize: '12px',
            },
          });

          edges.push({
            id: `edge-${branchId}-${childId}`,
            source: branchId,
            target: childId,
            style: { stroke: '#8b5cf6' },
          });
        });
      }
    });

    setMindMapNodes(nodes);
    setMindMapEdges(edges);
  };

  // Tải ghi chú âm thanh khi khởi tạo
  useEffect(() => {
    fetchAudioNotes();
  }, []);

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

                    {/* CỬA SỔ CHAT CHÍNH */}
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
            return (
                <div className="mindmap-layout">
                    <aside className="notes-sidebar">
                        <h3 className="sidebar-title">Audio Notes</h3>
                        <div className="notes-list">
                            {audioNotes.map(note => (
                                <div 
                                    key={note._id} 
                                    className={`note-item ${activeNoteId === note._id ? 'active' : ''}`}
                                    onClick={() => loadAudioNote(note._id)}
                                >
                                    <span className="note-title">{note.title}</span>
                                    <button 
                                        className="delete-btn"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            deleteAudioNote(note._id);
                                        }}
                                    >
                                        🗑️
                                    </button>
                                </div>
                            ))}
                            {audioNotes.length === 0 && (
                                <p className="empty-message">No audio notes yet. Upload one in the Record page!</p>
                            )}
                        </div>
                    </aside>

                    <section className="mindmap-main">
                        {currentNote && currentNote.mindMap ? (
                            <div className="mindmap-container">
                                <div className="mindmap-header">
                                    <h2>Mind Map</h2>
                                    <button 
                                        className="summary-toggle-btn"
                                        onClick={() => setShowSummary(!showSummary)}
                                    >
                                        {showSummary ? '📝 Hide Summary' : '📝 Show Summary'}
                                    </button>
                                </div>
                                <div style={{ width: '100%', height: '600px' }}>
                                    <ReactFlow
                                        nodes={mindMapNodes}
                                        edges={mindMapEdges}
                                        fitView
                                    >
                                        <Background />
                                        <Controls />
                                        <MiniMap />
                                    </ReactFlow>
                                </div>
                                {showSummary && (
                                    <div className="note-details">
                                        <div className="detail-section full-width">
                                            <h3>Summary</h3>
                                            <div className="summary-content">
                                                {currentNote.summary}
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div className="empty-state">
                                <h2>🧠 Mind Map Viewer</h2>
                                <p>Select an audio note from the sidebar to view its mind map</p>
                            </div>
                        )}
                    </section>
                </div>
            );
        
        case PAGE_RECORD:
            return (
                <div className="record-layout">
                    <aside className="notes-sidebar">
                        <h3 className="sidebar-title">Audio Notes</h3>
                        <div className="notes-list">
                            {audioNotes.map(note => (
                                <div 
                                    key={note._id} 
                                    className={`note-item ${activeNoteId === note._id ? 'active' : ''}`}
                                    onClick={() => loadAudioNote(note._id)}
                                >
                                    <span className="note-title">{note.title}</span>
                                    <button 
                                        className="delete-btn"
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            deleteAudioNote(note._id);
                                        }}
                                    >
                                        🗑️
                                    </button>
                                </div>
                            ))}
                        </div>
                    </aside>

                    <section className="record-main">
                        <div className="upload-section">
                            <h2>🎙️ Audio to Text & Summary</h2>
                            <p className="description">Upload an audio file to automatically transcribe and generate a summary with mind map</p>
                            
                            <div className="upload-area">
                                <input 
                                    type="file" 
                                    ref={fileInputRef}
                                    accept="audio/*"
                                    onChange={handleFileChange}
                                    className="file-input"
                                />
                                {audioFile && (
                                    <p className="selected-file">Selected: {audioFile.name}</p>
                                )}
                                <button 
                                    onClick={handleAudioUpload}
                                    disabled={!audioFile || uploadLoading}
                                    className="upload-btn"
                                >
                                    {uploadLoading ? '⏳ Processing...' : '📤 Upload & Process'}
                                </button>
                            </div>
                        </div>

                        {currentNote && (
                            <div className="results-section">
                                <div className="result-card">
                                    <h3>📝 Transcription</h3>
                                    <div className="result-content">
                                        {currentNote.transcription}
                                    </div>
                                </div>

                                <div className="result-card">
                                    <h3>✨ Summary</h3>
                                    <div className="result-content summary-content">
                                        {currentNote.summary}
                                    </div>
                                </div>

                                <div className="action-hint">
                                    <p>💡 View the mind map in the Mindmap tab!</p>
                                </div>
                            </div>
                        )}
                    </section>
                </div>
            );
            
        default:
            return null;
    }
  };

  return (
    <div className="app-container">
      {/* THANH ĐIỀU HƯỚNG DỌC (Điều hướng toàn cục) */}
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