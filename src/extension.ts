import * as vscode from 'vscode';
import axios from 'axios';
import { ChatPanel } from './chatPanel';

interface GenerateRequest {
    prompt: string;
    context?: string;
    max_tokens?: number;
    temperature?: number;
    include_actions?: boolean;
}

interface GenerateResponse {
    generated_code: string;
    tokens_used: number;
    model: string;
    actions?: any[];
}

interface ActionRequest {
    actions: any[];
}

export function activate(context: vscode.ExtensionContext) {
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
        ChatPanel.createOrShow(context.extensionUri);
    });

    context.subscriptions.push(
        generateCodeDisposable,
        generateAndExecuteDisposable,
        getContextDisposable,
        configureDisposable,
        openChatDisposable
    );
}

async function generateCode(autoExecute: boolean = false) {
    try {
        // Obtener configuración
        const config = vscode.workspace.getConfiguration('cursorAILocal');
        const apiUrl = config.get<string>('apiUrl', 'http://localhost:8000');
        const maxTokens = config.get<number>('maxTokens', 1000);
        const temperature = config.get<number>('temperature', 0.7);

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
            const request: GenerateRequest = {
                prompt,
                context,
                max_tokens: maxTokens,
                temperature,
                include_actions: autoExecute
            };

            // Llamar API
            const response = await axios.post(`${apiUrl}/generate`, request);
            const result: GenerateResponse = response.data;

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
                vscode.window.showInformationMessage(
                    `Código generado usando ${result.model} (${result.tokens_used} tokens)`
                );

                // Si hay acciones y autoExecute está habilitado
                if (autoExecute && result.actions && result.actions.length > 0) {
                    const execute = await vscode.window.showInformationMessage(
                        `Se encontraron ${result.actions.length} acciones. ¿Ejecutarlas?`,
                        'Sí', 'No'
                    );

                    if (execute === 'Sí') {
                        await executeActions(result.actions, apiUrl);
                    }
                }
            }

            progress.report({ increment: 100 });
        });

    } catch (error) {
        console.error('Error generating code:', error);
        vscode.window.showErrorMessage(`Error generando código: ${error}`);
    }
}

async function executeActions(actions: any[], apiUrl: string) {
    try {
        await vscode.window.withProgress({
            location: vscode.ProgressLocation.Notification,
            title: "Ejecutando acciones...",
            cancellable: false
        }, async (progress) => {
            const request: ActionRequest = { actions };
            
            const response = await axios.post(`${apiUrl}/execute-actions`, request);
            const result = response.data;

            if (result.successful > 0) {
                vscode.window.showInformationMessage(
                    `Ejecutadas ${result.successful}/${result.executed_actions} acciones exitosamente`
                );
            } else {
                vscode.window.showWarningMessage(
                    `Error ejecutando acciones: ${result.results[0]?.error || 'Error desconocido'}`
                );
            }
        });

    } catch (error) {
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
        const apiUrl = config.get<string>('apiUrl', 'http://localhost:8000');

        await vscode.window.withProgress({
            location: vscode.ProgressLocation.Notification,
            title: "Obteniendo contexto del workspace...",
            cancellable: false
        }, async (progress) => {
            const filePath = vscode.workspace.asRelativePath(document.uri);
            
            const response = await axios.post(`${apiUrl}/get-context`, {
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

    } catch (error) {
        console.error('Error getting context:', error);
        vscode.window.showErrorMessage(`Error obteniendo contexto: ${error}`);
    }
}

async function configure() {
    try {
        // Abrir configuración
        await vscode.commands.executeCommand('workbench.action.openSettings', 'cursorAILocal');
        
        vscode.window.showInformationMessage(
            'Configuración abierta. Asegúrate de que el servidor backend esté ejecutándose en la URL especificada.'
        );

    } catch (error) {
        console.error('Error opening configuration:', error);
        vscode.window.showErrorMessage(`Error abriendo configuración: ${error}`);
    }
}

export function deactivate() {
    console.log('Cursor AI Local extension is now deactivated!');
} 