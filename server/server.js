const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { GoogleGenAI } = require('@google/genai');
require('dotenv').config();

const app = express();
const port = 5000;

// Middleware
app.use(cors());
app.use(express.json());
app.use('/uploads', express.static('uploads'));

// Cấu hình Multer để tải lên tệp âm thanh
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const uploadDir = 'uploads/';
        if (!fs.existsSync(uploadDir)) {
            fs.mkdirSync(uploadDir, { recursive: true });
        }
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, 'audio-' + uniqueSuffix + path.extname(file.originalname));
    }
});

const upload = multer({ 
    storage: storage,
    fileFilter: (req, file, cb) => {
        const allowedTypes = /mp3|wav|m4a|ogg|webm|flac|aac/;
        const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
        const mimetype = allowedTypes.test(file.mimetype) || file.mimetype.startsWith('audio/');
        
        if (mimetype && extname) {
            return cb(null, true);
        } else {
            cb(new Error('Only audio files are allowed!'));
        }
    },
    limits: { fileSize: 50 * 1024 * 1024 } // 50MB limit
});

// Khởi tạo Gemini API
const genAI = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// Kết nối cơ sở dữ liệu
const MONGO_URI = process.env.MONGO_URI;
mongoose.connect(MONGO_URI)
    .then(() => console.log("✅ Đã kết nối MongoDB!"))
    .catch((err) => console.error("❌ Lỗi kết nối DB:", err));

// Định nghĩa Model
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

// Schema ghi chú âm thanh
const audioNoteSchema = new mongoose.Schema({
    user: { type: String, required: true },
    title: { type: String, required: true },
    audioFilePath: { type: String, required: true },
    transcription: { type: String, required: true },
    summary: { type: String, required: true },
    mindMap: { type: Object }, // Structured mind map data
}, { timestamps: true });

const AudioNote = mongoose.model('AudioNote', audioNoteSchema);

// --- API ROUTES ---

// Lấy danh sách tất cả các cuộc trò chuyện (cho Sidebar)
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

// Lấy chi tiết một cuộc trò chuyện cụ thể
app.get('/api/chats/:id', async (req, res) => {
    try {
        const chat = await Chat.findById(req.params.id);
        if (!chat) return res.status(404).json({ error: 'Không tìm thấy chat' });
        res.json(chat);
    } catch (error) {
        res.status(500).json({ error: 'Lỗi lấy chi tiết chat' });
    }
});

// Gửi tin nhắn (Tạo mới HOẶC Cập nhật)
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

// Xóa một cuộc trò chuyện (Tùy chọn thêm)
app.delete('/api/chats/:id', async (req, res) => {
    try {
        await Chat.findByIdAndDelete(req.params.id);
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Lỗi xóa chat' });
    }
});

// --- API CHO GHI CHÚ ÂM THANH ---

// Tải lên tệp âm thanh và xử lý (phiên âm + tóm tắt + tạo sơ đồ tư duy)
app.post('/api/audio/upload', upload.single('audio'), async (req, res) => {
    const userId = 'guest_user_123';
    
    try {
        if (!req.file) {
            return res.status(400).json({ error: 'No audio file uploaded' });
        }

        const audioFilePath = req.file.path;
        const title = req.body.title || req.file.originalname;

        console.log('📤 Processing audio file:', audioFilePath);

        // Phiên âm âm thanh sử dụng Gemini
        console.log('🎤 Transcribing audio...');
        const transcription = await transcribeAudio(audioFilePath);
        
        if (!transcription) {
            return res.status(500).json({ error: 'Failed to transcribe audio' });
        }

        // Tạo bản tóm tắt
        console.log('📝 Generating summary...');
        const summary = await generateSummary(transcription);

        // Tạo sơ đồ tư duy từ bản tóm tắt
        console.log('🧠 Generating mind map...');
        const mindMap = await generateMindMap(summary);

        // Lưu vào cơ sở dữ liệu
        const audioNote = new AudioNote({
            user: userId,
            title: title,
            audioFilePath: audioFilePath,
            transcription: transcription,
            summary: summary,
            mindMap: mindMap
        });

        await audioNote.save();

        res.json({
            success: true,
            noteId: audioNote._id,
            transcription: transcription,
            summary: summary,
            mindMap: mindMap
        });

    } catch (error) {
        console.error('❌ Error processing audio:', error);
        res.status(500).json({ error: 'Error processing audio file', details: error.message });
    }
});

// Lấy tất cả ghi chú âm thanh
app.get('/api/audio/notes', async (req, res) => {
    const userId = 'guest_user_123';
    try {
        const notes = await AudioNote.find({ user: userId })
            .select('_id title createdAt')
            .sort({ createdAt: -1 });
        res.json(notes);
    } catch (error) {
        res.status(500).json({ error: 'Error fetching audio notes' });
    }
});

// Lấy chi tiết ghi chú âm thanh cụ thể
app.get('/api/audio/notes/:id', async (req, res) => {
    try {
        const note = await AudioNote.findById(req.params.id);
        if (!note) return res.status(404).json({ error: 'Note not found' });
        res.json(note);
    } catch (error) {
        res.status(500).json({ error: 'Error fetching note details' });
    }
});

// Xóa ghi chú âm thanh
app.delete('/api/audio/notes/:id', async (req, res) => {
    try {
        const note = await AudioNote.findById(req.params.id);
        if (note && note.audioFilePath) {
            // Delete audio file from disk
            if (fs.existsSync(note.audioFilePath)) {
                fs.unlinkSync(note.audioFilePath);
            }
        }
        await AudioNote.findByIdAndDelete(req.params.id);
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: 'Error deleting note' });
    }
});

// --- CÁC HÀM HỖ TRỢ ---

// Phiên âm âm thanh sử dụng Gemini API
async function transcribeAudio(audioFilePath) {
    try {
        // Read audio file
        const audioData = fs.readFileSync(audioFilePath);
        const audioBase64 = audioData.toString('base64');
        
        // Determine MIME type based on file extension
        const ext = path.extname(audioFilePath).toLowerCase();
        const mimeTypes = {
            '.mp3': 'audio/mp3',
            '.wav': 'audio/wav',
            '.m4a': 'audio/m4a',
            '.ogg': 'audio/ogg',
            '.webm': 'audio/webm',
            '.flac': 'audio/flac',
            '.aac': 'audio/aac'
        };
        const mimeType = mimeTypes[ext] || 'audio/mp3';

        const prompt = "Please transcribe this audio file accurately. Provide only the transcription text without any additional commentary.";

        const result = await genAI.models.generateContent({
            model: "gemini-2.5-flash",
            contents: [
                {
                    parts: [
                        {
                            inlineData: {
                                mimeType: mimeType,
                                data: audioBase64
                            }
                        },
                        { text: prompt }
                    ]
                }
            ]
        });

        const transcription = result.text;
        
        return transcription.trim();
    } catch (error) {
        console.error('Error transcribing audio:', error);
        throw error;
    }
}

// Tạo bản tóm tắt chi tiết sử dụng Gemini
async function generateSummary(text) {
    try {
        const prompt = `Please analyze the following text and create a comprehensive, well-structured summary.

Text to analyze:
${text}

Requirements for the summary:
1. Divide the content into logical sections/parts
2. Use bullet points for clarity
3. Be thorough and detailed - include all important information
4. Organize the information hierarchically
5. Highlight key concepts, main ideas, and supporting details

Format your response with clear section headings and bullet points. Make it detailed and comprehensive while remaining well-organized and easy to read.`;

        const result = await genAI.models.generateContent({
            model: "gemini-2.5-flash",
            contents: prompt
        });

        const summary = result.text.trim();
        
        return summary;
    } catch (error) {
        console.error('Error generating summary:', error);
        throw error;
    }
}

// Tạo cấu trúc sơ đồ tư duy từ bản tóm tắt
async function generateMindMap(summary) {
    try {
        const prompt = `Based on the following summary, create a hierarchical mind map structure. 
The mind map should have:
- A central topic/main idea
- 3-5 main branches (primary topics)
- 2-4 sub-branches for each main branch (supporting details)

Summary:
${summary}

Please format your response as JSON with the following structure:
{
    "central": "Main Topic",
    "branches": [
        {
            "title": "Branch 1",
            "children": ["Detail 1", "Detail 2", "Detail 3"]
        },
        {
            "title": "Branch 2",
            "children": ["Detail 1", "Detail 2"]
        }
    ]
}`;

        const result = await genAI.models.generateContent({
            model: "gemini-2.5-flash",
            contents: prompt
        });

        let responseText = result.text;
        
        // Clean up the response
        responseText = responseText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
        
        const mindMap = JSON.parse(responseText);
        
        return mindMap;
    } catch (error) {
        console.error('Error generating mind map:', error);
        throw error;
    }
}

app.listen(port, () => {
    console.log(`Server chạy tại http://localhost:${port}`);
});