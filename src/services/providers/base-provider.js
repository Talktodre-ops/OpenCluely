const EventEmitter = require('events');

/**
 * Base class for all LLM providers
 * Provides a unified interface for different AI providers
 */
class BaseLLMProvider extends EventEmitter {
    constructor(name) {
        super();
        this.name = name;
        this.isInitialized = false;
        this.requestCount = 0;
        this.errorCount = 0;
    }

    /**
     * Initialize the provider with API keys and configuration
     * @param {Object} config - Provider-specific configuration
     * @returns {Promise<void>}
     */
    async initialize(config) {
        throw new Error('initialize() must be implemented by provider');
    }

    /**
     * Process text with the LLM
     * @param {string} text - Input text
     * @param {Object} options - Processing options
     * @param {string} options.systemPrompt - System instruction
     * @param {Array} options.conversationHistory - Previous messages
     * @param {number} options.temperature - Randomness (0-1)
     * @param {number} options.maxTokens - Max output tokens
     * @returns {Promise<{response: string, metadata: Object}>}
     */
    async processText(text, options = {}) {
        throw new Error('processText() must be implemented by provider');
    }

    /**
     * Process image with the LLM
     * @param {Buffer} imageBuffer - Image data
     * @param {string} mimeType - Image MIME type
     * @param {string} instruction - Text instruction
     * @param {Object} options - Processing options
     * @returns {Promise<{response: string, metadata: Object}>}
     */
    async processImage(imageBuffer, mimeType, instruction, options = {}) {
        throw new Error('processImage() must be implemented by provider');
    }

    /**
     * Test connection to the provider
     * @returns {Promise<{success: boolean, message: string}>}
     */
    async testConnection() {
        try {
            const result = await this.processText('Hello', { maxTokens: 10 });
            return {
                success: true,
                message: `${this.name} connection successful`,
                response: result.response
            };
        } catch (error) {
            return {
                success: false,
                message: `${this.name} connection failed: ${error.message}`,
                error: error.message
            };
        }
    }

    /**
     * Get provider statistics
     * @returns {Object}
     */
    getStats() {
        return {
            name: this.name,
            isInitialized: this.isInitialized,
            requestCount: this.requestCount,
            errorCount: this.errorCount,
            successRate: this.requestCount > 0
                ? ((this.requestCount - this.errorCount) / this.requestCount * 100).toFixed(2) + '%'
                : 'N/A'
        };
    }

    /**
     * Check if provider supports image processing
     * @returns {boolean}
     */
    supportsImages() {
        return false;
    }

    /**
     * Check if provider supports streaming
     * @returns {boolean}
     */
    supportsStreaming() {
        return false;
    }
}

module.exports = BaseLLMProvider;
