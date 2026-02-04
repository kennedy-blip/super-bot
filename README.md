# 🤖 SuperBot - Advanced AI Chatbot

A powerful, feature-rich AI chatbot built with React, TypeScript, and Google's Gemini AI. This chatbot comes with voice input, file analysis, screen sharing, and a unique incognito mode for privacy.

![SuperBot](https://img.shields.io/badge/SuperBot-AI%20Chatbot-blue)
![React](https://img.shields.io/badge/React-18-61dafb)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-4-38bdf8)
![Gemini AI](https://img.shields.io/badge/Gemini-AI-orange)

## ✨ Features

### 🎯 Core Features
- **AI-Powered Conversations** - Powered by Google's Gemini AI (1.5 Flash/Pro)
- **Smart Model Fallback** - Automatically tries multiple models if one fails
- **Persistent Chat History** - Messages saved to localStorage (optional)

### 🎤 Voice Input
- Click the microphone button to speak
- Uses Web Speech API for real-time speech recognition
- Visual recording indicator

### 📁 File & Media Support
- **Image Upload** - Upload and analyze images (PNG, JPG, GIF, WebP)
- **Video Upload** - Share videos for AI analysis (MP4, WebM, MOV)
- **Document Upload** - Upload text files and documents
- **Folder Upload** - Upload entire folders at once

### 🖥️ Screen Sharing
- Capture your screen and share with the AI
- Perfect for getting help with what's on your screen
- One-click screen capture

### 🕵️ Incognito Mode
- **Privacy First** - Messages are NOT saved when enabled
- **Double-tap to Hide** - On mobile, double-tap to hide/show chat content
- **Stealth Mode** - Shows a privacy screen when hidden

### ⚙️ Flexible API Key Configuration
- Set API key via `.env` file
- Or enter directly in the Settings UI
- Secure storage with show/hide toggle

## 🚀 Quick Start

### Prerequisites
- Node.js 18+ installed
- A Google Gemini API key

### Installation

1. **Clone the repository**
   ```bash
   git clone https://github.com/yourusername/superbot.git
   cd superbot
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Set up your API key** (Choose one method)

   **Method A: Environment File**
   ```bash
   # Create .env file
   cp .env.example .env
   
   # Edit .env and add your key
   VITE_GEMINI_API_KEY=your_api_key_here
   ```

   **Method B: Settings UI**
   - Run the app
   - Click the ⚙️ Settings icon
   - Enter your API key

4. **Start the development server**
   ```bash
   npm run dev
   ```

5. **Open in browser**
   ```
   http://localhost:5173
   ```

## 🔑 Getting a Gemini API Key

1. Go to [Google AI Studio](https://makersuite.google.com/app/apikey)
2. Sign in with your Google account
3. Click "Create API Key"
4. Copy the key and add it to your app

## 📖 Usage Guide

### Basic Chat
Just type your message and press Enter or click Send.

### Voice Input
1. Click the 🎤 microphone button
2. Speak your message
3. Click again to stop recording
4. Your speech will be transcribed

### Upload Files
1. Click the 📎 paperclip icon
2. Select images, videos, or documents
3. Files will be attached to your next message

### Upload Folders
1. Click the 📁 folder icon
2. Select a folder
3. All supported files will be attached

### Screen Share
1. Click the 🖥️ monitor icon
2. Choose what to share (screen, window, or tab)
3. A screenshot will be captured and attached

### Incognito Mode
1. Click ⚙️ Settings
2. Toggle "Incognito Mode" on
3. On mobile: Double-tap anywhere to hide/show content

## 🛠️ Tech Stack

- **Frontend**: React 18 with TypeScript
- **Styling**: Tailwind CSS 4
- **Build Tool**: Vite
- **AI**: Google Gemini API
- **Speech**: Web Speech API
- **Icons**: Lucide React

## 📁 Project Structure

```
superbot/
├── src/
│   ├── components/
│   │   ├── ChatMessage.tsx    # Individual message display
│   │   ├── ChatInput.tsx      # Input with attachments
│   │   ├── SettingsModal.tsx  # Settings panel
│   │   └── IncognitoOverlay.tsx
│   ├── hooks/
│   │   ├── useGemini.ts       # Gemini API integration
│   │   ├── useSpeechRecognition.ts
│   │   ├── useScreenShare.ts
│   │   ├── useFileUpload.ts
│   │   └── useIncognito.ts
│   ├── types/
│   │   └── index.ts           # TypeScript types
│   ├── App.tsx                # Main app component
│   ├── index.css              # Tailwind styles
│   └── main.tsx               # Entry point
├── .env.example               # Environment template
├── postcss.config.js          # PostCSS config
├── index.html
└── README.md
```

## ⚠️ Troubleshooting

### "Model not found" Error
The app automatically tries multiple models. If all fail:
- Check your API key is valid
- Ensure you have API access enabled

### "Quota exceeded" Error
- Free tier has daily limits
- Wait a few minutes and try again
- Or create a new API key in a different project

### Voice input not working
- Ensure you're using Chrome, Edge, or Safari
- Grant microphone permissions when prompted
- Check that your microphone is working

### Screen share not working
- Use Chrome or Edge (Firefox has limited support)
- Grant screen sharing permissions

## 🔒 Privacy & Security

- API keys are stored in localStorage (browser only)
- Incognito mode prevents message persistence
- No data is sent to any server except Google's Gemini API
- All processing happens client-side

## 📄 License

MIT License - feel free to use this project for personal or commercial purposes.

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

1. Fork the project
2. Create your feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

## 📧 Support

If you have any questions or issues, please open an issue on GitHub.

---

Made with ❤️ using React, TypeScript, and Gemini AI