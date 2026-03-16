import { generateText } from 'ai';
import { google } from '@ai-sdk/google';

async function test() {
  process.env.GOOGLE_GENERATIVE_AI_API_KEY = "AIzaSyCF3zhEGXfgQ-8uMnOW83nbJWHpRQALD8s";
  try {
     const { text } = await generateText({
         model: google('models/gemini-1.5-pro-latest'),
         prompt: "Say hello",
     });
     console.log("SUCCESS:", text);
  } catch(e) {
     console.error(e);
  }
}
test();
