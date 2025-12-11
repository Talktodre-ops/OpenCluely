const BaseLLMProvider = require('./base-provider');
const { GoogleGenerativeAI } = require('@google/generative-ai');
const logger = require('../../core/logger').createServiceLogger('GEMINI');

class GeminiProvider extends BaseLLMProvider {
    constructor() {
        super('Gemini');
        this.client = null;
        this.model = null;
        this.modelName = 'gemini-1.5-flash';
    }

    async initialize(config) {
        const apiKey = config.apiKey || process.env.GEMINI_API_KEY;

        if (!apiKey || apiKey === 'your-api-key-here') {
            logger.warn('Gemini API key not configured');
            return;
        }

        try {
            this.client = new GoogleGenerativeAI(apiKey);
            this.modelName = config.model || 'gemini-1.5-flash';
            this.model = this.client.getGenerativeModel({ model: this.modelName });
            this.isInitialized = true;

            logger.info('Gemini provider initialized', { model: this.modelName });
        } catch (error) {
            logger.error('Failed to initialize Gemini provider', { error: error.message });
            throw error;
        }
    }

    async processText(text, options = {}) {
        if (!this.isInitialized) {
            throw new Error('Gemini provider not initialized');
        }

        const startTime = Date.now();
        this.requestCount++;

        try {
            const request = {
                contents: [],
                generationConfig: {
                    temperature: options.temperature || 0.7,
                    maxOutputTokens: options.maxTokens || 2048,
                    topK: 40,
                    topP: 0.95
                }
            };

            // Add system instruction if provided
            if (options.systemPrompt) {
                request.systemInstruction = { parts: [{ text: options.systemPrompt }] };
            }

            // Add conversation history
            if (options.conversationHistory && options.conversationHistory.length > 0) {
                options.conversationHistory.forEach(msg => {
                    request.contents.push({
                        role: msg.role === 'model' ? 'model' : 'user',
                        parts: [{ text: msg.content }]
                    });
                });
            }

            // Add current message
            request.contents.push({
                role: 'user',
                parts: [{ text: text }]
            });

            const result = await this.model.generateContent(request);
            const response = result.response.text();
            const processingTime = Date.now() - startTime;

            logger.info('Gemini text processing completed', {
                processingTime,
                inputLength: text.length,
                outputLength: response.length
            });

            return {
                response,
                metadata: {
                    provider: this.name,
                    model: this.modelName,
                    processingTime
                }
            };
        } catch (error) {
            this.errorCount++;
            logger.error('Gemini text processing failed', { error: error.message });
            throw error;
        }
    }

    async processImage(imageBuffer, mimeType, instruction, options = {}) {
        if (!this.isInitialized) {
            throw new Error('Gemini provider not initialized');
        }

        const startTime = Date.now();
        this.requestCount++;

        try {
            const base64 = imageBuffer.toString('base64');

            const request = {
                contents: [
                    {
                        role: 'user',
                        parts: [
                            { text: instruction },
                            { inlineData: { data: base64, mimeType } }
                        ]
                    }
                ],
                generationConfig: {
                    temperature: options.temperature || 0.7,
                    maxOutputTokens: options.maxTokens || 2048,
                    topK: 40,
                    topP: 0.95
                }
            };

            if (options.systemPrompt) {
                request.systemInstruction = { parts: [{ text: options.systemPrompt }] };
            }

            const result = await this.model.generateContent(request);
            const response = result.response.text();
            const processingTime = Date.now() - startTime;

            logger.info('Gemini image processing completed', {
                processingTime,
                imageSize: imageBuffer.length,
                outputLength: response.length
            });

            return {
                response,
                metadata: {
                    provider: this.name,
                    model: this.modelName,
                    processingTime,
                    isImageAnalysis: true
                }
            };
        } catch (error) {
            this.errorCount++;
            logger.error('Gemini image processing failed', { error: error.message });
            throw error;
        }
    }

    supportsImages() {
        return true;
    }

    supportsStreaming() {
        return false;
    }
}

module.exports = GeminiProvider;
