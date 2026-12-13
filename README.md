TruthTrace AI 🔎

Verify Before You Believe.

TruthTrace AI is an AI-assisted fact-checking platform designed to help users investigate news, social media claims, and screenshot-based information.

Our goal is simple: encourage people to examine evidence and verify information before believing or sharing it.

✨ Features

- Claim Analysis: Submit a text claim for AI-assisted investigation.
- Screenshot Upload: Upload JPG, PNG, and WebP images.
- OCR Extraction: Extract text from screenshots using Tesseract.js.
- Web Evidence Search: Discover relevant web sources.
- Published Fact Checks: Search for existing fact-check reviews.
- Claim History: Save and revisit previous investigations in the same browser.
- Mobile-Friendly UI: Responsive interface with animated visual elements.

🛠️ Technology Stack

Component| Technology
Frontend| HTML, CSS, JavaScript
OCR| Tesseract.js
Backend| Cloudflare Workers
AI Analysis| Google Gemini API
Web Search| Tavily API
Fact-Check Search| Google Fact Check Tools API
History| Browser Local Storage

🏗️ Architecture

1. User submits a text claim or screenshot.
2. Tesseract.js extracts text from screenshots when needed.
3. Frontend sends the claim to the backend.
4. Backend connects to configured AI and search services.
5. Relevant information is processed and returned.
6. Frontend displays the available assessment and evidence.

🔌 Backend API Endpoints

Base URL:

"https://truthtrace-api.chetangupta212008.workers.dev"

Method| Endpoint| Purpose
GET| "/api/health"| Check backend status
POST| "/api/claims/analyze"| Analyze a claim
POST| "/api/evidence/search"| Search web evidence
POST| "/api/factchecks/search"| Search published fact checks

🔐 Environment Variables

Configure these as Cloudflare Worker secrets. Never expose API keys in frontend code or GitHub.

- "GEMINI_API_KEY"
- "TAVILY_API_KEY"
- "GOOGLE_FACT_CHECK_API_KEY" (optional)

🚀 Getting Started

1. Clone or download this repository.
2. Open "index.html" in a browser or deploy it using a static hosting service.
3. Configure the Cloudflare Worker backend.
4. Add the required API secrets to the Worker.
5. Deploy the Worker and verify "/api/health".
6. Test the frontend features.

⚠️ Important Limitations

- AI-generated assessments can be inaccurate.
- Search results are evidence leads, not automatic proof.
- OCR can make mistakes when screenshots are unclear.
- Claim history is stored locally and does not synchronize across devices.
- Availability of fact-check results depends on the connected service.
- Users should always inspect original sources before making conclusions.

🎯 Project Vision

TruthTrace AI aims to promote digital literacy, responsible information sharing, and critical thinking.

Don't just believe it. Verify it.

---

Developed as a student innovation project for the Rack It Up Hackathon 2026.
