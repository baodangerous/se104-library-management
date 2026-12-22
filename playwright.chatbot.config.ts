import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e', testMatch: 'chatbot.spec.ts', fullyParallel: false, workers: 1,
  use: { baseURL: 'http://127.0.0.1:3101', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'node --import tsx backend/chatbotDemo.ts',
    url: 'http://127.0.0.1:3101/api/health', reuseExistingServer: false,
    env: { CHATBOT_DEMO_PORT: '3101', CHATBOT_AI_ENABLED: 'false' },
  },
});
