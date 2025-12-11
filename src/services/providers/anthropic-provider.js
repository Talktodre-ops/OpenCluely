const BaseLLMProvider = require('./base-provider');
const Anthropic = require('@anthropic-ai/sdk');
const logger = require('../../core/logger').createServiceLogger('ANTHROPIC');

class AnthropicProvider extends BaseLLMProvider {
    constructor() {
        super('Anthropic');
        this.client = null;
        this.model = 'claude-3-5-sonnet-20241022'; // Latest Claude
    }

    async initialize(config) {
        const apiKey = config.apiKey || process.env.ANTHROPIC_API_KEY;

        if (!apiKey || apiKey === 'your-api-key-here') {
            logger.warn('Anthropic API key not configured');
            return;
        }

        try {
            this.client = new Anthropic({
                apiKey,
                dangerouslyAllowBrowser: true // Safe in Electron main process
            });
            this.model = config.model || 'claude-3-5-sonnet-20241022';
            this.isInitialized = true;

            logger.info('Anthropic provider initialized', { model: this.model });
        } catch (error) {
            logger.error('Failed to initialize Anthropic provider', { error: error.message });
            throw error;
        }
    }

    async processText(text, options = {}) {
        if (!this.isInitialized) {
            throw new Error('Anthropic provider not initialized');
        }

        const startTime = Date.now();
        this.requestCount++;

        try {
            const messages = [];

            // Add conversation history
            if (options.conversationHistory && options.conversationHistory.length > 0) {
                options.conversationHistory.forEach(msg => {
                    messages.push({
                        role: msg.role === 'model' ? 'assistant' : msg.role,
                        content: msg.content
                    });
                });
            }

            // Add current message
            messages.push({
                role: 'user',
                content: text
            });

            const response = await this.client.messages.create({
                model: this.model,
                max_tokens: options.maxTokens || 2048,
                temperature: options.temperature || 0.7,
                ...(options.systemPrompt && { system: options.systemPrompt }),
                messages: messages
            });

            const responseText = response.content[0].text;
            const processingTime = Date.now() - startTime;

            logger.info('Anthropic text processing completed', {
                processingTime,
                inputLength: text.length,
                outputLength: responseText.length
            });

            return {
                response: responseText,
                metadata: {
                    provider: this.name,
                    model: this.model,
                    processingTime,
                    tokensUsed: response.usage?.input_tokens + response.usage?.output_tokens || 0,
                    inputTokens: response.usage?.input_tokens || 0,
                    outputTokens: response.usage?.output_tokens || 0
                }
            };
        } catch (error) {
            this.errorCount++;
            logger.error('Anthropic text processing failed', { error: error.message });
            throw error;
        }
    }

    async processImage(imageBuffer, mimeType, instruction, options = {}) {
        if (!this.isInitialized) {
            throw new Error('Anthropic provider not initialized');
        }

        const startTime = Date.now();
        this.requestCount++;

        try {
            const base64Image = imageBuffer.toString('base64');

            // Claude uses specific media type format
            const mediaType = mimeType.includes('png') ? 'image/png' :
                mimeType.includes('jpeg') ? 'image/jpeg' :
                    mimeType.includes('jpg') ? 'image/jpeg' :
                        mimeType.includes('webp') ? 'image/webp' :
                            'image/png';

            const response = await this.client.messages.create({
                model: this.model,
                max_tokens: options.maxTokens || 2048,
                temperature: options.temperature || 0.7,
                ...(options.systemPrompt && { system: options.systemPrompt }),
                messages: [
                    {
                        role: 'user',
                        content: [
                            {
                                type: 'image',
                                source: {
                                    type: 'base64',
                                    media_type: mediaType,
                                    data: base64Image
                                }
                            },
                            {
                                type: 'text',
                                text: instruction
                            }
                        ]
                    }
                ]
            });

            const responseText = response.content[0].text;
            const processingTime = Date.now() - startTime;

            logger.info('Anthropic image processing completed', {
                processingTime,
                imageSize: imageBuffer.length,
                outputLength: responseText.length
            });

            return {
                response: responseText,
                metadata: {
                    provider: this.name,
                    model: this.model,
                    processingTime,
                    tokensUsed: response.usage?.input_tokens + response.usage?.output_tokens || 0,
                    isImageAnalysis: true
                }
            };
        } catch (error) {
            this.errorCount++;
            logger.error('Anthropic image processing failed', { error: error.message });
            throw error;
        }
    }

    supportsImages() {
        return true;
    }

    supportsStreaming() {
        return true;
    }
}

module.exports = AnthropicProvider;
