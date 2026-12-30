import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
    testDir: './e2e',
    timeout: 10_000,
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    // A failure blocks the deploy, so give a slow CI machine a second chance
    retries: process.env.CI ? 1 : 0,
    reporter: 'list',
    use: {
        baseURL: `http://127.0.0.1:${PORT}`,
        screenshot: 'only-on-failure',
        trace: 'retain-on-failure'
    },
    projects: [
        { name: 'chromium', use: { ...devices['Desktop Chrome'] } }
    ],
    webServer: {
        command: `node e2e/server.js ${PORT}`,
        url: `http://127.0.0.1:${PORT}/index.html`,
        // Never silently test whatever else happens to be on this port
        reuseExistingServer: false
    }
});
