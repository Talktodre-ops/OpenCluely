const { desktopCapturer } = require('electron');
const EventEmitter = require('events');
const logger = require('../core/logger').createServiceLogger('SCREEN-SHARE');

/**
 * Detects when screen sharing is active by monitoring desktop capture sources
 * Emits events when sharing starts/stops so windows can auto-hide
 */
class ScreenShareDetectorService extends EventEmitter {
    constructor() {
        super();
        this.isScreenBeingShared = false;
        this.monitorInterval = null;
        this.checkIntervalMs = 2000; // Check every 2 seconds
        this.lastSourceCount = 0;
        this.suspiciousSourceNames = [
            'screen', 'display', 'monitor', 'desktop',
            'zoom', 'teams', 'meet', 'webex', 'skype'
        ];
    }

    /**
     * Start monitoring for screen share activity
     */
    startMonitoring() {
        if (this.monitorInterval) {
            logger.warn('Screen share monitoring already active');
            return;
        }

        // The current heuristic is noisy on Windows and can hide all windows
        // during normal usage. Keep detection opt-in there for stability.
        const forceEnable = String(process.env.ENABLE_SCREEN_SHARE_DETECTION || '').toLowerCase() === 'true';
        if (process.platform === 'win32' && !forceEnable) {
            logger.warn('Screen share detection disabled on Windows (set ENABLE_SCREEN_SHARE_DETECTION=true to enable)');
            return;
        }

        logger.info('Starting screen share detection');
        this.monitorInterval = setInterval(() => this.checkForScreenShare(), this.checkIntervalMs);

        // Immediate check
        this.checkForScreenShare();
    }

    /**
     * Stop monitoring
     */
    stopMonitoring() {
        if (this.monitorInterval) {
            clearInterval(this.monitorInterval);
            this.monitorInterval = null;
            logger.info('Stopped screen share detection');
        }
    }

    /**
     * Check if screen sharing is currently active
     * This is a heuristic - not 100% reliable across all platforms
     */
    async checkForScreenShare() {
        try {
            // Get all available desktop capture sources
            const sources = await desktopCapturer.getSources({
                types: ['screen', 'window'],
                thumbnailSize: { width: 1, height: 1 } // Minimal to reduce overhead
            });

            // Heuristic 1: Sudden increase in capture sources (unreliable)
            const screenSources = sources.filter(s => s.id.startsWith('screen'));
            const currentCount = screenSources.length;

            // Heuristic 2: Check for known screen sharing app windows
            const sharingApps = sources.filter(source => {
                const name = source.name.toLowerCase();
                return this.suspiciousSourceNames.some(keyword => name.includes(keyword));
            });

            // Heuristic 3: On some platforms, active screen share creates a new source
            const wasSharing = this.isScreenBeingShared;
            const isNowSharing = sharingApps.length > this.lastSourceCount && sharingApps.length > 2;

            this.lastSourceCount = sharingApps.length;

            if (isNowSharing && !wasSharing) {
                this.isScreenBeingShared = true;
                logger.warn('Screen sharing detected - hiding windows');
                this.emit('screen-share-started');
            } else if (!isNowSharing && wasSharing) {
                this.isScreenBeingShared = false;
                logger.info('Screen sharing stopped - restoring windows');
                this.emit('screen-share-stopped');
            }

        } catch (error) {
            logger.error('Error checking for screen share', { error: error.message });
        }
    }

    /**
     * Manual trigger for testing
     */
    simulateScreenShareStart() {
        if (!this.isScreenBeingShared) {
            this.isScreenBeingShared = true;
            logger.info('Simulated screen share start');
            this.emit('screen-share-started');
        }
    }

    simulateScreenShareStop() {
        if (this.isScreenBeingShared) {
            this.isScreenBeingShared = false;
            logger.info('Simulated screen share stop');
            this.emit('screen-share-stopped');
        }
    }

    getStatus() {
        return {
            isMonitoring: !!this.monitorInterval,
            isScreenBeingShared: this.isScreenBeingShared,
            checkIntervalMs: this.checkIntervalMs
        };
    }
}

// Export singleton
module.exports = new ScreenShareDetectorService();
