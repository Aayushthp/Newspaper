const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY || "AIzaSyCF3zhEGXfgQ-8uMnOW83nbJWHpRQALD8s";
const query = encodeURIComponent("Central Bank news broadcast");
const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&q=${query}&type=video&videoEmbeddable=true&order=relevance&maxResults=3&key=${apiKey}`;

fetch(url).then(res => res.text()).then(t => console.log(t));
