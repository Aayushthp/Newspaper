const fs = require('fs');
let env = fs.readFileSync('.env.local', 'utf8');
env = env.replace('GEMINI_API_KEY=', 'GOOGLE_GENERATIVE_AI_API_KEY=');
fs.writeFileSync('.env.local', env);
