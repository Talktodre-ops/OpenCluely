const BaseLLMProvider = require('./base-provider');
const OpenAI = require('openai');
const logger = require('../../core/logger').createServiceLogger('OPENAI');

class OpenAIProvider extends BaseLLMProvider {
    constructor() {
        super('OpenAI');
        this.client = null;
        this.model = 'gpt-4o'; // Latest and fastest GPT-4
    }

    async initialize(config) {
        const apiKey = config.apiKey || process.env.OPENAI_API_KEY;

        if (!apiKey || apiKey === 'your-api-key-here') {
            logger.warn('OpenAI API key not configured');
            return;
        }

        try {
            this.client = new OpenAI({
                apiKey,
                dangerouslyAllowBrowser: true // Safe in Electron main process
            });
            this.model = config.model || 'gpt-4o';
            this.isInitialized = true;

            logger.info('OpenAI provider initialized', { model: this.model });
        } catch (error) {
            logger.error('Failed to initialize OpenAI provider', { error: error.message });
            throw error;
        }
    }

    async processText(text, options = {}) {
        if (!this.isInitialized) {
            throw new Error('OpenAI provider not initialized');
        }

        const startTime = Date.now();
        this.requestCount++;

        try {
            const messages = [];
            const validRoles = new Set(['user', 'assistant', 'system']);

            // Add conversation history
            if (options.conversationHistory && options.conversationHistory.length > 0) {
                options.conversationHistory.forEach(msg => {
                    const mappedRole = msg.role === 'model' ? 'assistant' : msg.role;
                    if (!validRoles.has(mappedRole)) return;
                    if (typeof msg.content !== 'string' || !msg.content.trim()) return;
                    messages.push({
                        role: mappedRole,
                        content: msg.content
                    });
                });
            }

            // Add current message
            messages.push({
                role: 'user',
                content: text
            });

            const completion = await this.client.chat.completions.create({
                model: this.model,
                messages: messages,
                temperature: options.temperature || 0.7,
                max_tokens: options.maxTokens || 2048,
                ...(options.systemPrompt && {
                    messages: [
                        { role: 'system', content: options.systemPrompt },
                        ...messages
                    ]
                })
            });

            const response = completion.choices[0].message.content;
            const processingTime = Date.now() - startTime;

            logger.info('OpenAI text processing completed', {
                processingTime,
                inputLength: text.length,
                outputLength: response.length
            });

            return {
                response,
                metadata: {
                    provider: this.name,
                    model: this.model,
                    processingTime,
                    tokensUsed: completion.usage?.total_tokens || 0,
                    promptTokens: completion.usage?.prompt_tokens || 0,
                    completionTokens: completion.usage?.completion_tokens || 0
                }
            };
        } catch (error) {
            this.errorCount++;
            logger.error('OpenAI text processing failed', { error: error.message });
            throw error;
        }
    }

    async processImage(imageBuffer, mimeType, instruction, options = {}) {
        if (!this.isInitialized) {
            throw new Error('OpenAI provider not initialized');
        }

        const startTime = Date.now();
        this.requestCount++;

        try {
            const base64Image = imageBuffer.toString('base64');
            const imageUrl = `data:${mimeType};base64,${base64Image}`;

            const messages = [
                {
                    role: 'user',
                    content: [
                        { type: 'text', text: instruction },
                        { type: 'image_url', image_url: { url: imageUrl } }
                    ]
                }
            ];

            const completion = await this.client.chat.completions.create({
                model: this.model,
                messages: options.systemPrompt
                    ? [{ role: 'system', content: options.systemPrompt }, ...messages]
                    : messages,
                temperature: options.temperature || 0.7,
                max_tokens: options.maxTokens || 2048
            });

            const response = completion.choices[0].message.content;
            const processingTime = Date.now() - startTime;

            logger.info('OpenAI image processing completed', {
                processingTime,
                imageSize: imageBuffer.length,
                outputLength: response.length
            });

            return {
                response,
                metadata: {
                    provider: this.name,
                    model: this.model,
                    processingTime,
                    tokensUsed: completion.usage?.total_tokens || 0,
                    isImageAnalysis: true
                }
            };
        } catch (error) {
            this.errorCount++;
            logger.error('OpenAI image processing failed', { error: error.message });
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

module.exports = OpenAIProvider;
