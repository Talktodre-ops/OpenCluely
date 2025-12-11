const { promptLoader } = require('../../../src/core/prompt-loader');
const fs = require('fs');
const path = require('path');

// Mock fs
jest.mock('fs');

describe('PromptLoader', () => {
    beforeEach(() => {
        // Clear mocks and reset singleton state if possible (though singleton makes it hard)
        jest.clearAllMocks();
        promptLoader.prompts.clear();
        promptLoader.promptsLoaded = false;
    });

    test('should load prompts from file system', () => {
        const mockPromptsDir = 'mock/prompts';
        const mockFiles = ['dsa.md', 'ignored.txt'];
        const mockContent = 'Mock DSA Prompt';

        // Mock fs.readdirSync to return files
        fs.readdirSync.mockReturnValue(mockFiles);
        // Mock fs.readFileSync to return content
        fs.readFileSync.mockReturnValue(mockContent);
        // Mock fs.existsSync or others if needed

        // Trigger load
        promptLoader.loadPrompts();

        expect(fs.readdirSync).toHaveBeenCalled();
        expect(promptLoader.getSkillPrompt('dsa')).toBe(mockContent);
    });

    test('should normalize skill names', () => {
        expect(promptLoader.normalizeSkillName('AlgorithmS')).toBe('dsa');
        expect(promptLoader.normalizeSkillName('DSA')).toBe('dsa');
    });

    test('should inject programming language', () => {
        const basePrompt = 'Solve this problem.';
        // Manually set prompt in map to avoid fs loading
        promptLoader.prompts.set('dsa', basePrompt);
        promptLoader.promptsLoaded = true;

        const promptWithCpp = promptLoader.getSkillPrompt('dsa', 'cpp');
        expect(promptWithCpp).toContain('IMPLEMENTATION LANGUAGE: C++');
        expect(promptWithCpp).toContain('```cpp```');
    });

    test('should not inject language for non-coding skills', () => {
        const basePrompt = 'Be nice.';
        promptLoader.prompts.set('behavioral', basePrompt);

        // behavioral is not in skillsRequiringProgrammingLanguage by default, 
        // but normalizeSkillName('behavioral') works. 
        // Check requiresProgrammingLanguage list in PromptLoader class
        // It only has 'dsa' by default in constructor.

        const prompt = promptLoader.getSkillPrompt('behavioral', 'cpp');
        expect(prompt).toBe(basePrompt);
    });
});
