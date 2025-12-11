const OpenAI = require('openai');
const EventEmitter = require('events');
const logger = require('../core/logger').createServiceLogger('WHISPER');
const config = require('../core/config');
const fs = require('fs');
const path = require('path');
const os = require('os');

/**
 * OpenAI Whisper speech recognition service
 * Replacement for Azure Speech with better accuracy
 */
class WhisperService extends EventEmitter {
    constructor() {
        super();
        this.client = null;
        this.isRecording = false;
        this.isInitialized = false;
        this.recordingProcess = null;
        this.audioBuffer = [];
        this.tempAudioFile = null;
    }

    async initialize() {
        const apiKey = config.getApiKey('OPENAI');

        if (!apiKey || apiKey === 'your-api-key-here') {
            logger.warn('OpenAI API key not configured - Whisper unavailable');
            this.emit('status', 'API key not configured');
            return false;
        }

        try {
            this.client = new OpenAI({ apiKey });
            this.isInitialized = true;
            logger.info('Whisper service initialized');
            this.emit('status', 'Whisper ready');
            return true;
        } catch (error) {
            logger.error('Failed to initialize Whisper', { error: error.message });
            this.emit('error', error.message);
            return false;
        }
    }

    isAvailable() {
        return this.isInitialized;
    }

    async startRecording() {
        if (!this.isInitialized) {
            const initialized = await this.initialize();
            if (!initialized) {
                this.emit('error', 'Whisper not initialized');
                return;
            }
        }

        if (this.isRecording) {
            logger.warn('Already recording');
            return;
        }

        this.isRecording = true;
        this.audioBuffer = [];

        // Create temp file for audio
        this.tempAudioFile = path.join(os.tmpdir(), `whisper-${Date.now()}.webm`);

        this.emit('recording-started');
        logger.info('Started recording for Whisper');

        // Note: Actual audio recording requires native modules or browser APIs
        // For Electron, you'd use desktopCapturer or navigator.mediaDevices
        // This is a placeholder - actual implementation would capture audio
    }

    stopRecording() {
        if (!this.isRecording) {
            return;
        }

        this.isRecording = false;
        this.emit('recording-stopped');
        logger.info('Stopped recording');

        // Process the recorded audio
        this.processAudio();
    }

    async processAudio() {
        if (!this.tempAudioFile || !fs.existsSync(this.tempAudioFile)) {
            logger.warn('No audio file to process');
            return;
        }

        try {
            logger.info('Processing audio with Whisper API');

            const transcription = await this.client.audio.transcriptions.create({
                file: fs.createReadStream(this.tempAudioFile),
                model: 'whisper-1',
                language: 'en', // Auto-detect or configurable
                response_format: 'text'
            });

            logger.info('Transcription completed', {
                textLength: transcription.length
            });

            this.emit('transcription', transcription);

            // Cleanup temp file
            try {
                fs.unlinkSync(this.tempAudioFile);
            } catch (cleanupError) {
                logger.debug('Failed to cleanup temp file', { error: cleanupError.message });
            }

        } catch (error) {
            logger.error('Whisper transcription failed', { error: error.message });
            this.emit('error', error.message);
        }
    }

    /**
     * Transcribe an existing audio file
     * @param {string} audioFilePath - Path to audio file
     * @returns {Promise<string>} Transcribed text
     */
    async transcribeFile(audioFilePath) {
        if (!this.isInitialized) {
            throw new Error('Whisper service not initialized');
        }

        try {
            const transcription = await this.client.audio.transcriptions.create({
                file: fs.createReadStream(audioFilePath),
                model: 'whisper-1',
                response_format: 'text'
            });

            return transcription;
        } catch (error) {
            logger.error('File transcription failed', { error: error.message });
            throw error;
        }
    }

    getStatus() {
        return {
            isInitialized: this.isInitialized,
            isRecording: this.isRecording,
            model: 'whisper-1'
        };
    }
}

// Export singleton
module.exports = new WhisperService();
