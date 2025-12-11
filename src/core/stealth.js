const os = require('os');
const logger = require('./logger').createServiceLogger('STEALTH');

/**
 * Stealth utilities for process disguising and randomization
 */
class StealthManager {
    constructor() {
        this.processNames = this.getProcessNamesForPlatform();
        this.currentProcessName = null;
    }

    getProcessNamesForPlatform() {
        const platform = process.platform;

        const names = {
            darwin: [
                'Terminal',
                'Activity Monitor',
                'Finder',
                'System Preferences',
                'Dock',
                'WindowServer',
                'Safari Helper',
                'kernel_task',
                'launchd',
                'cfprefsd'
            ],
            win32: [
                'System',
                'dwm.exe',
                'explorer.exe',
                'svchost.exe',
                'RuntimeBroker.exe',
                'SearchApp.exe',
                'StartMenuExperienceHost.exe',
                'ctfmon.exe',
                'conhost.exe',
                'backgroundTaskHost.exe'
            ],
            linux: [
                'systemd',
                'kworker',
                'ksoftirqd',
                'migration',
                'rcu_sched',
                'watchdog',
                'gnome-shell',
                'Xorg',
                'pulseaudio',
                'dbus-daemon'
            ]
        };

        return names[platform] || names.darwin;
    }

    randomizeProcessName() {
        const names = this.processNames;
        const randomName = names[Math.floor(Math.random() * names.length)];

        try {
            process.title = randomName;
            this.currentProcessName = randomName;
            logger.info(`Process disguised as: ${randomName}`);
            return randomName;
        } catch (error) {
            logger.error('Failed to set process name', { error: error.message });
            return null;
        }
    }

    setProcessName(name) {
        try {
            process.title = name;
            this.currentProcessName = name;
            logger.info(`Process name set to: ${name}`);
            return name;
        } catch (error) {
            logger.error('Failed to set process name', { error: error.message });
            return null;
        }
    }

    getCurrentProcessName() {
        return this.currentProcessName || process.title;
    }

    getAvailableNames() {
        return [...this.processNames];
    }
}

module.exports = new StealthManager();
