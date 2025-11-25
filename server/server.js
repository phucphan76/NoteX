const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
require('dotenv').config();

const app = express();
const port = 5000;

// Middleware
app.use(cors());
app.use(express.json());

// Database Connection
const MONGO_URI = process.env.MONGO_URI;
mongoose.connect(MONGO_URI)
    .then(() => console.log("✅ Đã kết nối MongoDB!"))
    .catch((err) => console.error("❌ Lỗi kết nối DB:", err));

// Model Definition
const chatSchema = new mongoose.Schema({
    user: { type: String, required: true },
    title: { type: String, default: 'New Chat' },
    messages: [{
        sender: { type: String, required: true },
        text: { type: String, required: true },
        timestamp: { type: Date, default: Date.now },
    }]
}, { timestamps: true });

const Chat = mongoose.model('Chat', chatSchema);

// --- API ROUTES ---

// 1. Lấy danh sách tất cả các cuộc trò chuyện (cho Sidebar)
// Chỉ lấy _id và title để nhẹ dữ liệu
app.get('/api/chats', async (req, res) => {
    const userId = 'guest_user_123';
    try {
        const chats = await Chat.find({ user: userId })
            .select('_id title createdAt') // Chỉ lấy các trường cần thiết
            .sort({ createdAt: -1 }); // Mới nhất lên đầu
        res.json(chats);
    } catch (error) {
        res.status(500).json({ error: 'Lỗi lấy danh sách chat' });
    }
});

// 2. Lấy chi tiết một cuộc trò chuyện cụ thể
app.get('/api/chats/:id', async (req, res) => {
    try {
        const chat = await Chat.findById(req.params.id);
        if (!chat) return res.status(404).json({ error: 'Không tìm thấy chat' });
        res.json(chat);
    } catch (error) {
        res.status(500).json({ error: 'Lỗi lấy chi tiết chat' });
    }
});

// 3. Gửi tin nhắn (Tạo mới HOẶC Cập nhật)
app.post('/api/chat', async (req, res) => {
    const { message, chatId } = req.body;
    const userId = 'guest_user_123';
    const aiResponseText = `AI trả lời: "${message}" (Mô phỏng)`;

    try {
        let currentChat;

        // Nếu có chatId gửi lên, tìm chat đó để cập nhật
        if (chatId) {
            currentChat = await Chat.findById(chatId);
        }

        // Nếu không có chatId (hoặc không tìm thấy), tạo chat mới
        if (!currentChat) {
            currentChat = new Chat({
                user: userId,
                title: message.substring(0, 30) + (message.length > 30 ? '...' : ''), // Lấy tin nhắn đầu làm tiêu đề
                messages: []
            });
        }

        // Thêm tin nhắn
        currentChat.messages.push({ sender: 'user', text: message });
        currentChat.messages.push({ sender: 'ai', text: aiResponseText });

        // Cập nhật lại thời gian
        currentChat.updatedAt = new Date();
        
        await currentChat.save();

        res.json({
            success: true,
            response: aiResponseText,
            chatId: currentChat._id,
            newTitle: currentChat.title // Trả về tiêu đề để cập nhật sidebar nếu cần
        });

    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Lỗi xử lý tin nhắn' });
    }
});

// 4. Xóa một cuộc trò chuyện (Tùy chọn thêm)
app.delete('/api/chats/:id', async (req, res) => {
    try {
        await Chat.findByIdAndDelete(req.params.id);
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Lỗi xóa chat' });
    }
});

app.listen(port, () => {
    console.log(`Server chạy tại http://localhost:${port}`);
});