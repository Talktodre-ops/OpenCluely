const OpenAI = require('openai');
const EventEmitter = require('events');
const logger = require('../core/logger').createServiceLogger('WHISPER');
const config = require('../core/config');
const fs = require('fs');
const path = require('path');
const os = require('os');

class WhisperService extends EventEmitter {
    constructor() {
        super();
        this.client = null;
        this.isRecording = false;
        this.isInitialized = false;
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

    // Called by IPC when renderer signals recording has started
    notifyRecordingStarted() {
        this.isRecording = true;
        this.emit('recording-started');
        logger.info('Recording started (renderer MediaRecorder)');
    }

    // Called by IPC when renderer signals recording has stopped
    notifyRecordingStopped() {
        this.isRecording = false;
        this.emit('recording-stopped');
        logger.info('Recording stopped (renderer MediaRecorder)');
    }

    // Legacy stubs — kept so existing IPC handlers don't break
    startRecording() {
        this.notifyRecordingStarted();
    }

    stopRecording() {
        this.notifyRecordingStopped();
    }

    /**
     * Transcribe raw audio bytes sent from the renderer (MediaRecorder output).
     * @param {Buffer} audioBuffer
     * @param {string} mimeType  e.g. 'audio/webm' or 'audio/ogg'
     */
    async transcribeBuffer(audioBuffer, mimeType = 'audio/webm') {
        if (!this.isInitialized) {
            const ok = await this.initialize();
            if (!ok) throw new Error('Whisper not initialized');
        }

        // Pick a file extension Whisper accepts
        const ext = mimeType.includes('ogg') ? 'ogg'
                  : mimeType.includes('mp4') ? 'mp4'
                  : mimeType.includes('wav') ? 'wav'
                  : 'webm';

        const tempFile = path.join(os.tmpdir(), `whisper-${Date.now()}.${ext}`);

        try {
            fs.writeFileSync(tempFile, audioBuffer);

            const stats = fs.statSync(tempFile);
            if (stats.size < 500) {
                logger.warn('Audio buffer too small, skipping transcription', { size: stats.size });
                return null;
            }

            logger.info('Sending audio to Whisper API', { size: stats.size, ext });

            const transcription = await this.client.audio.transcriptions.create({
                file: fs.createReadStream(tempFile),
                model: 'whisper-1',
                response_format: 'text'
            });

            logger.info('Transcription complete', { length: transcription.length });
            this.emit('transcription', transcription);
            return transcription;

        } catch (error) {
            logger.error('Whisper transcription failed', { error: error.message });
            this.emit('error', error.message);
            throw error;
        } finally {
            try { fs.unlinkSync(tempFile); } catch (_) {}
        }
    }

    async transcribeFile(audioFilePath) {
        if (!this.isInitialized) throw new Error('Whisper service not initialized');

        const transcription = await this.client.audio.transcriptions.create({
            file: fs.createReadStream(audioFilePath),
            model: 'whisper-1',
            response_format: 'text'
        });

        return transcription;
    }

    getStatus() {
        return {
            isInitialized: this.isInitialized,
            isRecording: this.isRecording,
            model: 'whisper-1'
        };
    }
}

module.exports = new WhisperService();
