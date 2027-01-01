/** Le navigateur des essais et des images : celui de la variable CHROMIUM, celui du poste, ou celui de « npx playwright-core install chromium ». */
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright-core'), HERE = '/opt/pw-browsers/chromium';
export const launch = () => chromium.launch({ executablePath: process.env.CHROMIUM ?? (fs.existsSync(HERE) ? HERE : undefined), args: ['--no-sandbox', ...(process.env.CHROMIUM ? ['--headless=new'] : [])] });
