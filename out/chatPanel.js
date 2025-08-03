"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ChatPanel = void 0;
const vscode = __importStar(require("vscode"));
const axios_1 = __importDefault(require("axios"));
class ChatPanel {
    static createOrShow(extensionUri) {
        const column = vscode.window.activeTextEditor
            ? vscode.window.activeTextEditor.viewColumn
            : undefined;
        if (ChatPanel.currentPanel) {
            ChatPanel.currentPanel._panel.reveal(column);
            return;
        }
        const panel = vscode.window.createWebviewPanel(ChatPanel.viewType, 'MIA AI Chat', column || vscode.ViewColumn.One, {
            enableScripts: true,
            localResourceRoots: [
                vscode.Uri.joinPath(extensionUri, 'media'),
                vscode.Uri.joinPath(extensionUri, 'out/compiled')
            ]
        });
        ChatPanel.currentPanel = new ChatPanel(panel, extensionUri);
    }
    constructor(panel, extensionUri) {
        this._disposables = [];
        this._messages = [];
        this._panel = panel;
        this._extensionUri = extensionUri;
        this._setWebviewMessageListener(this._panel.webview);
        this._updateWebviewContent();
        this._panel.onDidDispose(() => this.dispose(), null, this._disposables);
    }
    dispose() {
        ChatPanel.currentPanel = undefined;
        this._panel.dispose();
        while (this._disposables.length) {
            const x = this._disposables.pop();
            if (x) {
                x.dispose();
            }
        }
    }
    async _setWebviewMessageListener(webview) {
        webview.onDidReceiveMessage(async (message) => {
            switch (message.command) {
                case 'sendMessage':
                    await this._handleUserMessage(message.text);
                    return;
                case 'insertCode':
                    await this._insertCodeToEditor(message.code, message.language);
                    return;
                case 'clearChat':
                    this._messages = [];
                    this._updateWebviewContent();
                    return;
            }
        }, undefined, this._disposables);
    }
    async _handleUserMessage(text) {
        // Agregar mensaje del usuario
        const userMessage = {
            id: Date.now().toString(),
            role: 'user',
            content: text,
            timestamp: new Date()
        };
        this._messages.push(userMessage);
        this._updateWebviewContent();
        try {
            // Obtener contexto del archivo actual
            const context = await this._getCurrentFileContext();
            // Generar respuesta
            const response = await this._generateResponse(text, context);
            // Agregar respuesta del asistente
            const assistantMessage = {
                id: (Date.now() + 1).toString(),
                role: 'assistant',
                content: response.generated_code,
                timestamp: new Date(),
                code: response.generated_code,
                language: 'python' // Por defecto, pero se puede detectar
            };
            this._messages.push(assistantMessage);
            this._updateWebviewContent();
        }
        catch (error) {
            // Agregar mensaje de error
            const errorMessage = {
                id: (Date.now() + 1).toString(),
                role: 'assistant',
                content: `❌ Error: ${error instanceof Error ? error.message : 'Error desconocido'}`,
                timestamp: new Date()
            };
            this._messages.push(errorMessage);
            this._updateWebviewContent();
        }
    }
    async _generateResponse(prompt, context) {
        const config = vscode.workspace.getConfiguration('cursorAILocal');
        const apiUrl = config.get('apiUrl', 'http://localhost:8001');
        const maxTokens = config.get('maxTokens', 1000);
        const temperature = config.get('temperature', 0.7);
        const request = {
            prompt,
            context,
            max_tokens: maxTokens,
            temperature,
            include_actions: false
        };
        const response = await axios_1.default.post(`${apiUrl}/generate`, request, {
            headers: { 'Content-Type': 'application/json' },
            timeout: 30000
        });
        return response.data;
    }
    async _getCurrentFileContext() {
        const editor = vscode.window.activeTextEditor;
        if (!editor) {
            return '';
        }
        const document = editor.document;
        const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);
        if (workspaceFolder) {
            const filePath = vscode.workspace.asRelativePath(document.uri);
            return `Archivo actual: ${filePath}\n\nContenido:\n${document.getText()}`;
        }
        return '';
    }
    async _insertCodeToEditor(code, language = 'python') {
        const editor = vscode.window.activeTextEditor;
        if (!editor) {
            vscode.window.showErrorMessage('No hay editor activo');
            return;
        }
        // Limpiar el código (remover markdown si existe)
        let cleanCode = code;
        if (code.includes('```')) {
            const codeBlockMatch = code.match(/```(?:python)?\s*([\s\S]*?)```/);
            if (codeBlockMatch) {
                cleanCode = codeBlockMatch[1].trim();
            }
        }
        // Insertar en la posición del cursor
        const position = editor.selection.active;
        await editor.edit(editBuilder => {
            editBuilder.insert(position, cleanCode + '\n');
        });
        vscode.window.showInformationMessage('Código insertado correctamente');
    }
    _updateWebviewContent() {
        this._panel.webview.html = this._getHtmlForWebview(this._panel.webview);
    }
    _getHtmlForWebview(webview) {
        const messagesHtml = this._messages.map(message => this._getMessageHtml(message)).join('');
        return `<!DOCTYPE html>
<html lang="es">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>MIA AI Chat</title>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }

        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            background: var(--vscode-editor-background);
            color: var(--vscode-editor-foreground);
            height: 100vh;
            display: flex;
            flex-direction: column;
        }

        .header {
            background: var(--vscode-titleBar-activeBackground);
            border-bottom: 1px solid var(--vscode-panel-border);
            padding: 12px 16px;
            display: flex;
            justify-content: space-between;
            align-items: center;
        }

        .header h1 {
            font-size: 16px;
            font-weight: 600;
            color: var(--vscode-titleBar-activeForeground);
        }

        .clear-btn {
            background: var(--vscode-button-secondaryBackground);
            color: var(--vscode-button-secondaryForeground);
            border: none;
            padding: 6px 12px;
            border-radius: 4px;
            cursor: pointer;
            font-size: 12px;
        }

        .clear-btn:hover {
            background: var(--vscode-button-secondaryHoverBackground);
        }

        .chat-container {
            flex: 1;
            overflow-y: auto;
            padding: 16px;
            display: flex;
            flex-direction: column;
            gap: 16px;
        }

        .message {
            display: flex;
            gap: 12px;
            animation: fadeIn 0.3s ease-in;
        }

        @keyframes fadeIn {
            from { opacity: 0; transform: translateY(10px); }
            to { opacity: 1; transform: translateY(0); }
        }

        .message.user {
            flex-direction: row-reverse;
        }

        .avatar {
            width: 32px;
            height: 32px;
            border-radius: 50%;
            display: flex;
            align-items: center;
            justify-content: center;
            font-weight: bold;
            font-size: 14px;
            flex-shrink: 0;
        }

        .avatar.user {
            background: var(--vscode-button-background);
            color: var(--vscode-button-foreground);
        }

        .avatar.assistant {
            background: var(--vscode-textLink-foreground);
            color: white;
        }

        .message-content {
            flex: 1;
            max-width: 80%;
        }

        .message.user .message-content {
            text-align: right;
        }

        .message-text {
            background: var(--vscode-input-background);
            border: 1px solid var(--vscode-input-border);
            border-radius: 8px;
            padding: 12px;
            line-height: 1.5;
            white-space: pre-wrap;
        }

        .message.user .message-text {
            background: var(--vscode-button-background);
            color: var(--vscode-button-foreground);
        }

        .code-block {
            background: var(--vscode-textCodeBlock-background);
            border: 1px solid var(--vscode-textCodeBlock-border);
            border-radius: 6px;
            margin: 8px 0;
            overflow: hidden;
        }

        .code-header {
            background: var(--vscode-textCodeBlock-background);
            padding: 8px 12px;
            border-bottom: 1px solid var(--vscode-textCodeBlock-border);
            display: flex;
            justify-content: space-between;
            align-items: center;
            font-size: 12px;
            color: var(--vscode-descriptionForeground);
        }

        .code-actions {
            display: flex;
            gap: 8px;
        }

        .code-action-btn {
            background: var(--vscode-button-secondaryBackground);
            color: var(--vscode-button-secondaryForeground);
            border: none;
            padding: 4px 8px;
            border-radius: 4px;
            cursor: pointer;
            font-size: 11px;
        }

        .code-action-btn:hover {
            background: var(--vscode-button-secondaryHoverBackground);
        }

        .code-content {
            padding: 12px;
            font-family: 'Consolas', 'Monaco', monospace;
            font-size: 13px;
            line-height: 1.4;
            overflow-x: auto;
        }

        .input-container {
            border-top: 1px solid var(--vscode-panel-border);
            padding: 16px;
            background: var(--vscode-editor-background);
        }

        .input-wrapper {
            display: flex;
            gap: 8px;
            align-items: flex-end;
        }

        .input-field {
            flex: 1;
            background: var(--vscode-input-background);
            border: 1px solid var(--vscode-input-border);
            border-radius: 6px;
            padding: 12px;
            color: var(--vscode-input-foreground);
            font-family: inherit;
            font-size: 14px;
            resize: none;
            min-height: 44px;
            max-height: 120px;
            line-height: 1.4;
        }

        .input-field:focus {
            outline: none;
            border-color: var(--vscode-focusBorder);
        }

        .send-btn {
            background: var(--vscode-button-background);
            color: var(--vscode-button-foreground);
            border: none;
            border-radius: 6px;
            padding: 12px 16px;
            cursor: pointer;
            font-size: 14px;
            font-weight: 500;
            min-width: 80px;
        }

        .send-btn:hover {
            background: var(--vscode-button-hoverBackground);
        }

        .send-btn:disabled {
            background: var(--vscode-button-secondaryBackground);
            color: var(--vscode-button-secondaryForeground);
            cursor: not-allowed;
        }

        .timestamp {
            font-size: 11px;
            color: var(--vscode-descriptionForeground);
            margin-top: 4px;
        }

        .message.user .timestamp {
            text-align: right;
        }

        .typing-indicator {
            display: flex;
            gap: 4px;
            padding: 12px;
            color: var(--vscode-descriptionForeground);
        }

        .typing-dot {
            width: 6px;
            height: 6px;
            border-radius: 50%;
            background: currentColor;
            animation: typing 1.4s infinite ease-in-out;
        }

        .typing-dot:nth-child(1) { animation-delay: -0.32s; }
        .typing-dot:nth-child(2) { animation-delay: -0.16s; }

        @keyframes typing {
            0%, 80%, 100% { transform: scale(0.8); opacity: 0.5; }
            40% { transform: scale(1); opacity: 1; }
        }
    </style>
</head>
<body>
    <div class="header">
        <h1>🤖 MIA AI Chat</h1>
        <button class="clear-btn" onclick="clearChat()">Limpiar Chat</button>
    </div>
    
    <div class="chat-container" id="chatContainer">
        ${messagesHtml}
    </div>
    
    <div class="input-container">
        <div class="input-wrapper">
            <textarea 
                id="messageInput" 
                class="input-field" 
                placeholder="Escribe tu prompt aquí... (Ctrl+Enter para enviar)"
                rows="1"
            ></textarea>
            <button id="sendBtn" class="send-btn" onclick="sendMessage()">Enviar</button>
        </div>
    </div>

    <script>
        const vscode = acquireVsCodeApi();
        const messageInput = document.getElementById('messageInput');
        const sendBtn = document.getElementById('sendBtn');
        const chatContainer = document.getElementById('chatContainer');

        // Auto-resize textarea
        messageInput.addEventListener('input', function() {
            this.style.height = 'auto';
            this.style.height = Math.min(this.scrollHeight, 120) + 'px';
        });

        // Send message on Ctrl+Enter
        messageInput.addEventListener('keydown', function(e) {
            if (e.ctrlKey && e.key === 'Enter') {
                sendMessage();
            }
        });

        // Send message on Enter (but allow Shift+Enter for new line)
        messageInput.addEventListener('keypress', function(e) {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage();
            }
        });

        function sendMessage() {
            const text = messageInput.value.trim();
            if (!text) return;

            vscode.postMessage({
                command: 'sendMessage',
                text: text
            });

            messageInput.value = '';
            messageInput.style.height = 'auto';
            sendBtn.disabled = true;

            // Add typing indicator
            addTypingIndicator();
        }

        function addTypingIndicator() {
            const indicator = document.createElement('div');
            indicator.className = 'message';
            indicator.innerHTML = \`
                <div class="avatar assistant">M</div>
                <div class="message-content">
                    <div class="typing-indicator">
                        <div class="typing-dot"></div>
                        <div class="typing-dot"></div>
                        <div class="typing-dot"></div>
                    </div>
                </div>
            \`;
            chatContainer.appendChild(indicator);
            chatContainer.scrollTop = chatContainer.scrollHeight;
        }

        function insertCode(code, language) {
            vscode.postMessage({
                command: 'insertCode',
                code: code,
                language: language
            });
        }

        function copyCode(code) {
            navigator.clipboard.writeText(code).then(() => {
                vscode.postMessage({
                    command: 'showInfo',
                    message: 'Código copiado al portapapeles'
                });
            });
        }

        function clearChat() {
            vscode.postMessage({
                command: 'clearChat'
            });
        }

        // Enable/disable send button based on input
        messageInput.addEventListener('input', function() {
            sendBtn.disabled = !this.value.trim();
        });

        // Initial state
        sendBtn.disabled = true;
    </script>
</body>
</html>`;
    }
    _getMessageHtml(message) {
        const timeString = message.timestamp.toLocaleTimeString();
        const isUser = message.role === 'user';
        let contentHtml = `<div class="message-text">${this._escapeHtml(message.content)}</div>`;
        // Si es código, agregar el bloque de código
        if (message.code && !isUser) {
            contentHtml = `
                <div class="code-block">
                    <div class="code-header">
                        <span>📝 Código generado</span>
                        <div class="code-actions">
                            <button class="code-action-btn" onclick="copyCode(\`${this._escapeJs(message.code)}\`)">📋 Copiar</button>
                            <button class="code-action-btn" onclick="insertCode(\`${this._escapeJs(message.code)}\`, '${message.language || 'python'}')">📝 Insertar</button>
                        </div>
                    </div>
                    <div class="code-content">${this._escapeHtml(message.code)}</div>
                </div>
            `;
        }
        return `
            <div class="message ${isUser ? 'user' : 'assistant'}">
                <div class="avatar ${isUser ? 'user' : 'assistant'}">${isUser ? 'U' : 'M'}</div>
                <div class="message-content">
                    ${contentHtml}
                    <div class="timestamp">${timeString}</div>
                </div>
            </div>
        `;
    }
    _escapeHtml(text) {
        return text
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }
    _escapeJs(text) {
        return text
            .replace(/\\/g, '\\\\')
            .replace(/`/g, '\\`')
            .replace(/\$/g, '\\$');
    }
}
exports.ChatPanel = ChatPanel;
ChatPanel.viewType = 'cursorAIChat';
//# sourceMappingURL=chatPanel.js.map