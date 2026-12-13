
# TruthTrace AI 🔍
### AI-Powered News & Social Media Fact-Checking Platform

TruthTrace AI helps users investigate claims circulating across news and social media by combining AI-powered analysis, web evidence search, and published fact-check references.

## 🚨 Problem
Misleading information spreads quickly online. People often struggle to verify claims using reliable sources.

## 💡 Our Solution
TruthTrace AI provides a single platform to:
- Submit text claims for investigation.
- Upload images and extract text using OCR.
- Search the web for supporting evidence.
- Find relevant published fact-checks.
- View an AI-generated analysis when the AI service is available.

## ⚙️ Technology Stack
- Frontend: HTML, CSS, JavaScript
- Backend: Cloudflare Workers
- AI: Google Gemini API
- Web Search: Tavily API
- Fact-check references: Google Fact Check Tools API
- OCR: Tesseract.js

## 🏗️ Architecture
User → Frontend → Cloudflare Worker → External APIs → Results

## 🌐 Live Project
https://truthtrace-api.chetangupta212008.workers.dev/

## ⚠️ Limitations
- AI analysis and external APIs depend on service availability.
- Search results are evidence for investigation, not automatic proof.
- OCR may make mistakes when images are unclear.
- Users should verify important claims using original sources.

## 🔮 Future Scope
- Multilingual claim analysis
- Better source credibility evaluation
- Browser extension
- Improved image and video verification

## 👨‍💻 Project
Built for Rack It Up 2026.

**TruthTrace AI — Think Before You Believe.**
