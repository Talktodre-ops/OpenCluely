const logger = require('../core/logger').createServiceLogger('LLM');
const config = require('../core/config');
const { promptLoader } = require('../core/prompt-loader');
const { GeminiProvider, OpenAIProvider, AnthropicProvider } = require('./providers');

class LLMService {
  constructor() {
    this.providers = new Map();
    this.activeProvider = null;
    this.requestCount = 0;
    this.errorCount = 0;

    this.initializeProviders();
  }

  initializeProviders() {
    // Initialize all available providers
    const gemini = new GeminiProvider();
    const openai = new OpenAIProvider();
    const anthropic = new AnthropicProvider();

    this.providers.set('gemini', gemini);
    this.providers.set('openai', openai);
    this.providers.set('anthropic', anthropic);

    // Try to initialize each provider
    this.tryInitializeProvider('gemini', {
      apiKey: config.getApiKey('GEMINI'),
      model: config.get('llm.gemini.model') || 'gemini-1.5-flash'
    });

    this.tryInitializeProvider('openai', {
      apiKey: config.getApiKey('OPENAI'),
      model: 'gpt-4o'
    });

    this.tryInitializeProvider('anthropic', {
      apiKey: config.getApiKey('ANTHROPIC'),
      model: 'claude-3-5-sonnet-20241022'
    });

    // Set default active provider (prioritize OpenAI > Gemini > Anthropic)
    if (this.providers.get('openai')?.isInitialized) {
      this.activeProvider = 'openai';
      logger.info('Using OpenAI as default provider');
    } else if (this.providers.get('gemini')?.isInitialized) {
      this.activeProvider = 'gemini';
      logger.info('Using Gemini as default provider');
    } else if (this.providers.get('anthropic')?.isInitialized) {
      this.activeProvider = 'anthropic';
      logger.info('Using Anthropic as default provider');
    } else {
      logger.warn('No LLM providers initialized');
    }
  }

  async tryInitializeProvider(name, config) {
    const provider = this.providers.get(name);
    if (!provider) return;

    try {
      await provider.initialize(config);
      logger.info(`${name} provider initialized successfully`);
    } catch (error) {
      logger.warn(`Failed to initialize ${name} provider`, { error: error.message });
    }
  }

  setActiveProvider(providerName) {
    const provider = this.providers.get(providerName);
    if (!provider) {
      throw new Error(`Unknown provider: ${providerName}`);
    }
    if (!provider.isInitialized) {
      throw new Error(`Provider ${providerName} not initialized`);
    }
    this.activeProvider = providerName;
    logger.info(`Switched to ${providerName} provider`);
  }

  getProvider() {
    if (!this.activeProvider) {
      throw new Error('No active LLM provider');
    }
    return this.providers.get(this.activeProvider);
  }

  get isInitialized() {
    return this.activeProvider && this.providers.get(this.activeProvider)?.isInitialized;
  }

  /**
   * Process image with skill context
   */
  async processImageWithSkill(imageBuffer, mimeType, activeSkill, sessionMemory = [], programmingLanguage = null) {
    if (!this.isInitialized) {
      throw new Error('LLM service not initialized. Check API key configuration.');
    }

    if (!imageBuffer || !Buffer.isBuffer(imageBuffer)) {
      throw new Error('Invalid image buffer provided');
    }

    const startTime = Date.now();
    this.requestCount++;

    try {
      const skillPrompt = promptLoader.getSkillPrompt(activeSkill, programmingLanguage) || '';
      const instruction = this.formatImageInstruction(activeSkill, programmingLanguage);

      const provider = this.getProvider();
      const result = await provider.processImage(imageBuffer, mimeType, instruction, {
        systemPrompt: skillPrompt,
        temperature: 0.7,
        maxTokens: 2048
      });

      // Enforce programming language in code fences if specified
      const finalResponse = programmingLanguage
        ? this.enforceProgrammingLanguage(result.response, programmingLanguage)
        : result.response;

      logger.logPerformance('LLM image processing', startTime, {
        provider: this.activeProvider,
        activeSkill,
        imageSize: imageBuffer.length,
        responseLength: finalResponse.length,
        programmingLanguage: programmingLanguage || 'not specified'
      });

      return {
        response: finalResponse,
        metadata: {
          ...result.metadata,
          skill: activeSkill,
          programmingLanguage,
          usedFallback: false,
          isImageAnalysis: true,
          mimeType
        }
      };
    } catch (error) {
      this.errorCount++;
      logger.error('LLM image processing failed', {
        provider: this.activeProvider,
        error: error.message,
        activeSkill
      });

      if (config.get('llm.gemini.fallbackEnabled')) {
        return this.generateFallbackResponse('[image]', activeSkill);
      }
      throw error;
    }
  }

  /**
   * Process text with skill context
   */
  async processTextWithSkill(text, activeSkill, sessionMemory = [], programmingLanguage = null) {
    if (!this.isInitialized) {
      throw new Error('LLM service not initialized. Check API key configuration.');
    }

    const startTime = Date.now();
    this.requestCount++;

    try {
      const sessionManager = require('../managers/session.manager');
      let conversationHistory = [];
      let skillPrompt = '';

      if (sessionManager && typeof sessionManager.getConversationHistory === 'function') {
        conversationHistory = sessionManager.getConversationHistory(15);
        const skillContext = sessionManager.getSkillContext(activeSkill, programmingLanguage);
        skillPrompt = skillContext.skillPrompt || '';
      } else {
        skillPrompt = promptLoader.getSkillPrompt(activeSkill, programmingLanguage) || '';
      }

      const provider = this.getProvider();
      const result = await provider.processText(text, {
        systemPrompt: skillPrompt,
        conversationHistory,
        temperature: 0.7,
        maxTokens: 2048
      });

      const finalResponse = programmingLanguage
        ? this.enforceProgrammingLanguage(result.response, programmingLanguage)
        : result.response;

      logger.logPerformance('LLM text processing', startTime, {
        provider: this.activeProvider,
        activeSkill,
        textLength: text.length,
        responseLength: finalResponse.length,
        programmingLanguage: programmingLanguage || 'not specified'
      });

      return {
        response: finalResponse,
        metadata: {
          ...result.metadata,
          skill: activeSkill,
          programmingLanguage,
          usedFallback: false
        }
      };
    } catch (error) {
      this.errorCount++;
      logger.error('LLM text processing failed', {
        provider: this.activeProvider,
        error: error.message,
        activeSkill
      });

      if (config.get('llm.gemini.fallbackEnabled')) {
        return this.generateFallbackResponse(text, activeSkill);
      }
      throw error;
    }
  }

  formatImageInstruction(activeSkill, programmingLanguage) {
    if ((activeSkill || '').toLowerCase() === 'general') {
      return 'Analyze this screenshot and solve the visible question immediately. Support math, coding, debugging, and technical problem solving. Give the direct final answer first, then concise reasoning.';
    }
    const langNote = programmingLanguage ? ` Use only ${programmingLanguage.toUpperCase()} for any code.` : '';
    return `Analyze this image for a ${activeSkill.toUpperCase()} question. Extract the problem concisely and provide the best possible solution with explanation and final code.${langNote}`;
  }

  /**
   * Enforce programming language in code fences
   */
  enforceProgrammingLanguage(text, programmingLanguage) {
    try {
      if (!text || !programmingLanguage) return text;
      const norm = String(programmingLanguage).toLowerCase();
      const fenceTagMap = { cpp: 'cpp', c: 'c', python: 'python', java: 'java', javascript: 'javascript', js: 'javascript' };
      const fenceTag = fenceTagMap[norm] || norm || 'text';

      const replacedBackticks = text.replace(/```([^\n]*)\n/g, (match, info) => {
        const current = (info || '').trim();
        if (current.split(/\s+/)[0].toLowerCase() === fenceTag) return match;
        return '```' + fenceTag + '\n';
      });

      const normalizedTildes = replacedBackticks.replace(/~~~([^\n]*)\n/g, () => '```' + fenceTag + '\n');
      return normalizedTildes;
    } catch (_) {
      return text;
    }
  }

  generateFallbackResponse(text, activeSkill) {
    return {
      response: `I apologize, but I'm currently unable to process your ${activeSkill} request. Please check your internet connection and try again.`,
      metadata: {
        skill: activeSkill,
        processingTime: 0,
        usedFallback: true,
        provider: 'fallback'
      }
    };
  }

  async testConnection() {
    if (!this.isInitialized) {
      return {
        success: false,
        message: 'No LLM providers initialized',
        provider: null
      };
    }

    const provider = this.getProvider();
    const result = await provider.testConnection();
    return {
      ...result,
      provider: this.activeProvider
    };
  }

  getStats() {
    const providerStats = {};
    this.providers.forEach((provider, name) => {
      providerStats[name] = provider.getStats();
    });

    return {
      activeProvider: this.activeProvider,
      requestCount: this.requestCount,
      errorCount: this.errorCount,
      providers: providerStats
    };
  }

  getAvailableProviders() {
    const available = [];
    this.providers.forEach((provider, name) => {
      if (provider.isInitialized) {
        available.push({
          name,
          supportsImages: provider.supportsImages(),
          supportsStreaming: provider.supportsStreaming()
        });
      }
    });
    return available;
  }

  updateApiKey(provider, apiKey) {
    const providerInstance = this.providers.get(provider);
    if (!providerInstance) {
      throw new Error(`Unknown provider: ${provider}`);
    }

    const configMap = {
      gemini: { apiKey, model: config.get('llm.gemini.model') || 'gemini-1.5-flash' },
      openai: { apiKey, model: 'gpt-4o' },
      anthropic: { apiKey, model: 'claude-3-5-sonnet-20241022' }
    };

    this.tryInitializeProvider(provider, configMap[provider]);
  }
}

// Export singleton
module.exports = new LLMService();