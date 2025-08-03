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
exports.activate = activate;
exports.deactivate = deactivate;
const vscode = __importStar(require("vscode"));
const axios_1 = __importDefault(require("axios"));
const chatPanel_1 = require("./chatPanel");
function activate(context) {
    console.log('Cursor AI Local extension is now active!');
    // Registrar comandos
    let generateCodeDisposable = vscode.commands.registerCommand('cursor-ai-local.generateCode', async () => {
        await generateCode(false);
    });
    let generateAndExecuteDisposable = vscode.commands.registerCommand('cursor-ai-local.generateAndExecute', async () => {
        await generateCode(true);
    });
    let getContextDisposable = vscode.commands.registerCommand('cursor-ai-local.getContext', async () => {
        await getContext();
    });
    let configureDisposable = vscode.commands.registerCommand('cursor-ai-local.configure', async () => {
        await configure();
    });
    let openChatDisposable = vscode.commands.registerCommand('cursor-ai-local.openChat', () => {
        chatPanel_1.ChatPanel.createOrShow(context.extensionUri);
    });
    context.subscriptions.push(generateCodeDisposable, generateAndExecuteDisposable, getContextDisposable, configureDisposable, openChatDisposable);
}
async function generateCode(autoExecute = false) {
    try {
        // Obtener configuración
        const config = vscode.workspace.getConfiguration('cursorAILocal');
        const apiUrl = config.get('apiUrl', 'http://localhost:8000');
        const maxTokens = config.get('maxTokens', 1000);
        const temperature = config.get('temperature', 0.7);
        // Obtener prompt del usuario
        const prompt = await vscode.window.showInputBox({
            prompt: 'Describe qué código quieres generar:',
            placeHolder: 'Ej: Crear una función que valide un email',
            ignoreFocusOut: true
        });
        if (!prompt) {
            return;
        }
        // Obtener contexto del archivo actual
        const editor = vscode.window.activeTextEditor;
        let context = '';
        if (editor) {
            const document = editor.document;
            const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);
            if (workspaceFolder) {
                const filePath = vscode.workspace.asRelativePath(document.uri);
                context = `Archivo actual: ${filePath}\n\nContenido:\n${document.getText()}`;
            }
        }
        // Mostrar progreso
        await vscode.window.withProgress({
            location: vscode.ProgressLocation.Notification,
            title: "Generando código con Cursor AI Local...",
            cancellable: false
        }, async (progress) => {
            progress.report({ increment: 0 });
            // Preparar request
            const request = {
                prompt,
                context,
                max_tokens: maxTokens,
                temperature,
                include_actions: autoExecute
            };
            // Llamar API
            const response = await axios_1.default.post(`${apiUrl}/generate`, request);
            const result = response.data;
            progress.report({ increment: 50 });
            // Mostrar resultado
            if (result.generated_code) {
                // Crear documento con el código generado
                const document = await vscode.workspace.openTextDocument({
                    content: result.generated_code,
                    language: 'plaintext'
                });
                await vscode.window.showTextDocument(document);
                // Mostrar información
                vscode.window.showInformationMessage(`Código generado usando ${result.model} (${result.tokens_used} tokens)`);
                // Si hay acciones y autoExecute está habilitado
                if (autoExecute && result.actions && result.actions.length > 0) {
                    const execute = await vscode.window.showInformationMessage(`Se encontraron ${result.actions.length} acciones. ¿Ejecutarlas?`, 'Sí', 'No');
                    if (execute === 'Sí') {
                        await executeActions(result.actions, apiUrl);
                    }
                }
            }
            progress.report({ increment: 100 });
        });
    }
    catch (error) {
        console.error('Error generating code:', error);
        vscode.window.showErrorMessage(`Error generando código: ${error}`);
    }
}
async function executeActions(actions, apiUrl) {
    try {
        await vscode.window.withProgress({
            location: vscode.ProgressLocation.Notification,
            title: "Ejecutando acciones...",
            cancellable: false
        }, async (progress) => {
            const request = { actions };
            const response = await axios_1.default.post(`${apiUrl}/execute-actions`, request);
            const result = response.data;
            if (result.successful > 0) {
                vscode.window.showInformationMessage(`Ejecutadas ${result.successful}/${result.executed_actions} acciones exitosamente`);
            }
            else {
                vscode.window.showWarningMessage(`Error ejecutando acciones: ${result.results[0]?.error || 'Error desconocido'}`);
            }
        });
    }
    catch (error) {
        console.error('Error executing actions:', error);
        vscode.window.showErrorMessage(`Error ejecutando acciones: ${error}`);
    }
}
async function getContext() {
    try {
        const editor = vscode.window.activeTextEditor;
        if (!editor) {
            vscode.window.showWarningMessage('No hay archivo activo');
            return;
        }
        const document = editor.document;
        const workspaceFolder = vscode.workspace.getWorkspaceFolder(document.uri);
        if (!workspaceFolder) {
            vscode.window.showWarningMessage('No hay workspace abierto');
            return;
        }
        const config = vscode.workspace.getConfiguration('cursorAILocal');
        const apiUrl = config.get('apiUrl', 'http://localhost:8000');
        await vscode.window.withProgress({
            location: vscode.ProgressLocation.Notification,
            title: "Obteniendo contexto del workspace...",
            cancellable: false
        }, async (progress) => {
            const filePath = vscode.workspace.asRelativePath(document.uri);
            const response = await axios_1.default.post(`${apiUrl}/get-context`, {
                file_path: filePath,
                workspace_path: workspaceFolder.uri.fsPath
            });
            const result = response.data;
            // Mostrar contexto en un nuevo documento
            const contextContent = `Contexto del archivo: ${filePath}

Tamaño: ${result.file_size} caracteres

Contenido:
${result.context}`;
            const contextDocument = await vscode.workspace.openTextDocument({
                content: contextContent,
                language: 'markdown'
            });
            await vscode.window.showTextDocument(contextDocument);
        });
    }
    catch (error) {
        console.error('Error getting context:', error);
        vscode.window.showErrorMessage(`Error obteniendo contexto: ${error}`);
    }
}
async function configure() {
    try {
        // Abrir configuración
        await vscode.commands.executeCommand('workbench.action.openSettings', 'cursorAILocal');
        vscode.window.showInformationMessage('Configuración abierta. Asegúrate de que el servidor backend esté ejecutándose en la URL especificada.');
    }
    catch (error) {
        console.error('Error opening configuration:', error);
        vscode.window.showErrorMessage(`Error abriendo configuración: ${error}`);
    }
}
function deactivate() {
    console.log('Cursor AI Local extension is now deactivated!');
}
//# sourceMappingURL=extension.js.map