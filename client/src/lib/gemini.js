/**
 * Gemini AI helper — calls the Gemini 2.0 Flash model.
 * API key is read from localStorage (client-side only).
 */

const GEMINI_KEY = 'splitwise_gemini_key';

export function getGeminiKey() {
    return localStorage.getItem(GEMINI_KEY) || '';
}

export function setGeminiKey(key) {
    localStorage.setItem(GEMINI_KEY, key);
}

export async function callGemini(prompt) {
    const apiKey = getGeminiKey();

    if (!apiKey) {
        return 'Please set your Gemini API Key in Finance settings to enable AI insights!';
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${apiKey}`;
    const payload = { contents: [{ parts: [{ text: prompt }] }] };

    for (let attempt = 0; attempt < 3; attempt++) {
        try {
            const res = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
            const data = await res.json();
            return data.candidates?.[0]?.content?.parts?.[0]?.text || 'No response generated.';
        } catch (err) {
            if (attempt === 2) return 'Error: Failed to connect to AI. Please check your key and connection.';
            await new Promise(r => setTimeout(r, 1000 * Math.pow(2, attempt)));
        }
    }
}
