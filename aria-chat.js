/**
 * ARIA chat widget for Howell Forge website.
 * Set window.ARIA_CHAT_WS_URL (e.g. "wss://your-agent-host/ws/chat") to use live ARIA.
 * Same protocol as dashboard useAriaChat: send { message: "..." }, receive { type: "chunk", text } then { type: "done" }.
 * Or set data-aria-http="https://chat.howell-forge.com/chat" to use the Dell front desk:
 * POST { message, session_id } -> { reply }. With neither set, built-in answers are used.
 */
(function() {
    var ARIA_WS_URL = typeof window !== 'undefined' && (window.ARIA_CHAT_WS_URL || (function() {
        var s = document.currentScript;
        return s && s.getAttribute && s.getAttribute('data-aria-ws');
    })());
    var ARIA_HTTP_URL = typeof window !== 'undefined' && (window.ARIA_CHAT_HTTP_URL || (function() {
        var s = document.currentScript;
        return s && s.getAttribute && s.getAttribute('data-aria-http');
    })());
    var ARIA_SESSION = (function() {
        try {
            var id = sessionStorage.getItem('aria-session');
            if (!id) {
                id = Math.random().toString(36).slice(2) + Date.now().toString(36);
                sessionStorage.setItem('aria-session', id);
            }
            return id;
        } catch (e) { return Math.random().toString(36).slice(2); }
    })();

    var s = document.createElement('style');
    s.textContent = [
        '#aria-chat-wrap { position: fixed; bottom: 4rem; right: 1rem; z-index: 9999; }',
        '#aria-chat-btn { width: 56px; height: 56px; border-radius: 50%; background: linear-gradient(135deg, #0052ff, #003dbf); color: white; border: none; cursor: pointer; box-shadow: 0 4px 14px rgba(0,82,255,0.5); display: flex; align-items: center; justify-content: center; }',
        '#aria-chat-btn:hover { transform: scale(1.05); }',
        '#aria-chat-btn svg { width: 26px; height: 26px; }',
        '#aria-chat-panel { display: none; position: absolute; bottom: calc(100% + 10px); right: 0; width: 360px; max-width: calc(100vw - 2rem); height: 420px; background: #1a1a1a; border: 1px solid #333; border-radius: 12px; flex-direction: column; box-shadow: 0 8px 32px rgba(0,0,0,0.5); }',
        '#aria-chat-panel.open { display: flex; }',
        '#aria-chat-panel .head { padding: 0.75rem 1rem; border-bottom: 1px solid #333; color: #fff; font-weight: bold; display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; }',
        '#aria-chat-panel .head span { color: #4d9fff; font-size: 0.8rem; font-weight: normal; }',
        '#aria-chat-panel .head .aria-close { background: none; border: none; color: #888; font-size: 1.4rem; cursor: pointer; line-height: 1; padding: 0.25rem; flex-shrink: 0; }',
        '#aria-chat-panel .head .aria-close:hover { color: #fff; }',
        '#aria-chat-panel .msgs { flex: 1; overflow-y: auto; padding: 1rem; display: flex; flex-direction: column; gap: 0.75rem; }',
        '#aria-chat-panel .row { display: flex; gap: 0.5rem; padding: 0.75rem; border-top: 1px solid #333; }',
        '#aria-chat-panel input { flex: 1; padding: 0.5rem 0.75rem; background: #111; border: 1px solid #444; border-radius: 8px; color: #fff; font-size: 0.9rem; }',
        '#aria-chat-panel button.send { padding: 0.5rem 1rem; background: #0052ff; color: white; border: none; border-radius: 8px; cursor: pointer; font-size: 0.9rem; }',
        '.aria-msg { max-width: 85%; padding: 0.5rem 0.75rem; border-radius: 10px; font-size: 0.9rem; }',
        '.aria-msg.user { align-self: flex-end; background: #0052ff; color: white; }',
        '.aria-msg.bot { align-self: flex-start; background: #252525; border: 1px solid #444; color: #ddd; }',
        '.aria-msg.loading { align-self: flex-start; color: #888; font-style: italic; }'
    ].join('\n');
    document.head.appendChild(s);

    var wrap = document.createElement('div');
    wrap.id = 'aria-chat-wrap';
    wrap.innerHTML = [
        '<div id="aria-chat-panel">',
        '  <div class="head">Chat <span>— ARIA</span><button type="button" class="aria-close" id="aria-close-btn" aria-label="Minimize chat">×</button></div>',
        '  <div class="msgs" id="aria-msgs"><div class="aria-msg bot">Hi, I\'m ARIA. Ask about metal parts, Agent Forge, Forge Lens, GroundChiFlow, pricing, or quotes.</div></div>',
        '  <div class="row">',
        '    <input type="text" id="aria-input" placeholder="Type a message..." />',
        '    <button type="button" class="send" id="aria-send">Send</button>',
        '  </div>',
        '</div>',
        '<button type="button" id="aria-chat-btn" aria-label="Open chat">',
        '  <svg viewBox="0 0 24 24" fill="currentColor"><path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H6l-2 2V4h16v12z"/></svg>',
        '</button>'
    ].join('');
    document.body.appendChild(wrap);

    var panel = document.getElementById('aria-chat-panel');
    var btn = document.getElementById('aria-chat-btn');
    var msgs = document.getElementById('aria-msgs');
    var input = document.getElementById('aria-input');
    var sendBtn = document.getElementById('aria-send');

    function closePanel() { panel.classList.remove('open'); }
    btn.onclick = function() { panel.classList.toggle('open'); };
    var closeBtn = document.getElementById('aria-close-btn');
    if (closeBtn) closeBtn.onclick = closePanel;

    function addMsg(role, text, isLoading) {
        var d = document.createElement('div');
        d.className = 'aria-msg ' + role + (isLoading ? ' loading' : '');
        d.textContent = text || (isLoading ? 'ARIA is thinking…' : '');
        if (role === 'bot' && isLoading) d.setAttribute('data-aria-streaming', '1');
        msgs.appendChild(d);
        msgs.scrollTop = msgs.scrollHeight;
        return d;
    }

    function removeStreamingPlaceholder() {
        var el = msgs.querySelector('.aria-msg.bot.loading[data-aria-streaming="1"]');
        if (el) el.remove();
    }

    function stubReply(text) {
        var lower = text.toLowerCase().trim();

        if (/\bforge lens\b|forgelens|web3 agent kit/.test(lower))
            return 'Forge Lens is a read-only Web3 agent kit (local fork, ElizaOS templates). Example agents are hard-coded to refuse moving funds. Planned pricing: Lite free, Playbook $29, assisted setup $297. Stripe checkout is coming soon — see /forge-lens/ for details. Agent Forge ops crew is in development; see /agent-forge/ for status.';

        if (/\bquantum agent health\b|\bqah\b|reforge|rehab planning agent|pennylane.*rehab|rehab.*pennylane/.test(lower))
            return 'Quantum Agent Health (QAH) is a soft, secondary offer: clinic-adjacent rehab planning, GroundChiFlow handoff export, and simulator-first quantum-informed risk (PennyLane). Founding: $25/mo or $250/yr via ?page=qah or qah.html. Not FDA clearance; not a quantum-enabled-agents claim.';

        if (/price|pricing|cost|how much|497|1497|97\/?mo|monthly|one-?time|playbook|39|297|29|\b25\b|\b250\b|9\.99|79\.99/.test(lower))
            return 'Pricing on the site: GroundChiFlow $9.99/mo or $79.99/yr (Stripe). QAH founding $25/mo or $250/yr. Forge Lens (coming soon): Lite free, Playbook $29, assisted setup $297. Agent Forge sales are paused — no checkout until the product is ready. Metal parts: quote via contact or USDC on Base on the home page.';

        if (/quote|metal|part|cnc|machining|fabricat|order|prototype|custom part/.test(lower))
            return "For metal parts or CNC modeling: use the contact page or the quote section on the home page. Include material, dimensions, quantity, tolerances, and timeline. We'll reply within one business day.";

        if (/contact|email|reach|phone|call|hours|est/.test(lower))
            return 'Email chrishowell@howell-forge.com. Business hours: Mon–Fri 9–5 EST.';

        if (/agent forge|agentforge|agents?|crew|elizaos|eliza|deploy|forged?|business crew/.test(lower))
            return 'Agent Forge is a Python agent crew with Eliza-style memory — in active development at Howell Forge. Public sales are paused until we can deliver what we describe. Status: /agent-forge/. For read-only study templates, see Forge Lens at /forge-lens/.';

        if (/what is|what\'s|howell forge|who are you|tell me about/.test(lower))
            return 'Howell Forge combines Fusion 360 part modeling with Agent Forge (ops agents in development), GroundChiFlow (wellness app), optional QAH (soft secondary), and Forge Lens (read-only Web3 agent kit, checkout coming soon). Built by makers, for makers.';

        if (/stripe|payment|pay|buy|purchase|checkout|card/.test(lower))
            return 'Stripe checkout is live for GroundChiFlow and QAH (secondary). Agent Forge checkout is paused. Forge Lens checkout is coming soon. For metal parts we also accept USDC on Base — see Pay with USDC on the home page.';

        if (/usdc|crypto|base|wallet|0x/.test(lower))
            return 'We accept USDC on the Base network for metal parts. Send to the address shown on the home page. Only USDC on Base — other tokens or networks may result in loss of funds.';

        if (/^(hi|hello|hey|howdy|yo)\s*!?$|^hi there|good (morning|afternoon|evening)/.test(lower))
            return "Hi! I'm ARIA. I can help with metal parts, Agent Forge, Forge Lens, GroundChiFlow, QAH, pricing, or quotes. What would you like to know?";

        if (/help|what can you|what do you|options?|assist/.test(lower))
            return "I can answer about: Agent Forge (in development), Forge Lens Web3 kit, Quantum Agent Health / QAH ($25/mo founding), GroundChiFlow, metal parts, quotes, Stripe/USDC, and contact.";

        return "I'm ARIA. Try asking: \"What is Agent Forge?\" \"Forge Lens pricing?\" \"GroundChiFlow cost?\" or \"How do I get a quote for a part?\"";
    }

    var ws = null;

    function connectWS() {
        if (!ARIA_WS_URL || (ws && (ws.readyState === 0 || ws.readyState === 1))) return;
        try {
            ws = new WebSocket(ARIA_WS_URL);
            ws.onclose = function() { ws = null; };
            ws.onerror = function() { if (ws) ws.close(); };
        } catch (e) { ws = null; }
    }

    function sendToAria(text) {
        if (!ws || ws.readyState !== 1) return false;
        var streamingEl = addMsg('bot', 'ARIA is thinking…', true);
        var buf = '';
        var handler = function(e) {
            var data;
            try { data = JSON.parse(e.data); } catch { return; }
            if (data.type === 'chunk' && data.text) {
                buf += data.text;
                streamingEl.textContent = buf || 'ARIA is thinking…';
                streamingEl.classList.remove('loading');
                msgs.scrollTop = msgs.scrollHeight;
            }
            if (data.type === 'done') {
                ws.removeEventListener('message', handler);
                removeStreamingPlaceholder();
                addMsg('bot', buf || 'Sorry, I didn\'t get a response. Try again or email chrishowell@howell-forge.com.');
                sendBtn.disabled = false;
            }
            if (data.type === 'error') {
                ws.removeEventListener('message', handler);
                removeStreamingPlaceholder();
                addMsg('bot', 'Something went wrong. Please try again or email chrishowell@howell-forge.com.');
                sendBtn.disabled = false;
            }
        };
        ws.addEventListener('message', handler);
        ws.send(JSON.stringify({ message: text }));
        sendBtn.disabled = true;
        setTimeout(function() {
            if (streamingEl.parentNode && streamingEl.getAttribute('data-aria-streaming') === '1') {
                ws.removeEventListener('message', handler);
                removeStreamingPlaceholder();
                addMsg('bot', 'Request timed out. Try again or email chrishowell@howell-forge.com.');
                sendBtn.disabled = false;
            }
        }, 30000);
        return true;
    }

    function sendHttp(text) {
        addMsg('bot', 'ARIA is thinking…', true);
        sendBtn.disabled = true;
        var done = function(reply) {
            removeStreamingPlaceholder();
            addMsg('bot', reply);
            sendBtn.disabled = false;
        };
        var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
        var timer = setTimeout(function() { if (ctrl) ctrl.abort(); }, 30000);
        fetch(ARIA_HTTP_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: text, session_id: ARIA_SESSION }),
            signal: ctrl ? ctrl.signal : undefined
        }).then(function(r) { return r.json(); }).then(function(data) {
            clearTimeout(timer);
            done((data && data.reply) || stubReply(text));
        }).catch(function() {
            clearTimeout(timer);
            done(stubReply(text));
        });
    }

    function onSend() {
        var text = (input.value || '').trim();
        if (!text) return;
        addMsg('user', text);
        input.value = '';

        if (ARIA_HTTP_URL) {
            sendHttp(text);
            return;
        }

        if (!ARIA_WS_URL) {
            setTimeout(function() { addMsg('bot', stubReply(text)); }, 400);
            return;
        }

        connectWS();
        if (sendToAria(text)) return;

        var streamingEl = addMsg('bot', 'Connecting to ARIA…', true);
        sendBtn.disabled = true;
        var once = function() {
            if (ws && ws.readyState === 1) {
                ws.removeEventListener('open', once);
                removeStreamingPlaceholder();
                sendToAria(text);
                return;
            }
            if (ws && (ws.readyState === 2 || ws.readyState === 3)) {
                ws.removeEventListener('open', once);
                removeStreamingPlaceholder();
                addMsg('bot', 'ARIA is unavailable. Try again later or email chrishowell@howell-forge.com.');
                sendBtn.disabled = false;
            }
        };
        ws.onopen = once;
        setTimeout(function() {
            if (streamingEl.parentNode && streamingEl.textContent.indexOf('Connecting') >= 0) {
                ws.removeEventListener('open', once);
                removeStreamingPlaceholder();
                addMsg('bot', stubReply(text));
                sendBtn.disabled = false;
            }
        }, 5000);
    }

    sendBtn.onclick = onSend;
    input.onkeydown = function(e) { if (e.key === 'Enter') onSend(); }
})();
