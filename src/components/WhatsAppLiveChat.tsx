import React, { useState, useEffect, useRef } from 'react';
import { STOREFRONT_CATEGORIES } from '../types/store';
import { MessageCircle, X, Send, ExternalLink, Copy, Check } from 'lucide-react';

interface ChatMessage {
  id: string;
  sender: 'agent' | 'visitor';
  text: string;
  timestamp: string;
}

interface WhatsAppLiveChatProps {
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  selectedTopic?: string;
  customerName?: string;
}

const DEFAULT_WHATSAPP_DIGITS = String(
  import.meta.env.VITE_WHATSAPP_NUMBER || '263777689509'
)
  .replace(/[^0-9]/g, '') || '263777689509';

const CHAT_TOPICS: string[] = [...STOREFRONT_CATEGORIES, 'Order Support'];

const QUICK_PROMPTS: Record<string, string> = {
  'Offside Sportswear': 'Hi, I would like information on custom club kits and sportswear orders.',
  'Offside Industrial': 'Hi, I would like a quote for industrial workwear, uniforms, and PPE.',
  'Makokoba University': 'Hi, I am inquiring about Makokoba University merchandise availability and sizing.',
  'Sabeth Corporate Wear': 'Hi, I would like details on Sabeth Corporate Wear branded staff uniforms.',
  'Order Support': 'Hi, I need assistance checking or updating my order.',
};

function currentTimeLabel(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export const WhatsAppLiveChat: React.FC<WhatsAppLiveChatProps> = ({
  isOpen,
  onToggle,
  onClose,
  selectedTopic,
  customerName,
}) => {
  const [topic, setTopic] = useState<string>(selectedTopic || STOREFRONT_CATEGORIES[0]);
  const [visitorName, setVisitorName] = useState<string>(customerName || '');
  const [draft, setDraft] = useState<string>('');
  const [copied, setCopied] = useState<boolean>(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome-1',
      sender: 'agent',
      text: 'Welcome to Offside Apparell Live Support. Choose a brand division below and send your message to connect directly with our team on WhatsApp.',
      timestamp: currentTimeLabel(),
    },
  ]);

  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (selectedTopic && selectedTopic.trim()) {
      setTopic(selectedTopic.trim());
    }
  }, [selectedTopic]);

  useEffect(() => {
    if (customerName && !visitorName) {
      setVisitorName(customerName);
    }
  }, [customerName, visitorName]);

  useEffect(() => {
    if (isOpen) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [isOpen, messages.length]);

  const visitorMessages = messages.filter((m) => m.sender === 'visitor');
  const latestInquiryText =
    draft.trim() ||
    (visitorMessages.length > 0
      ? visitorMessages.map((m) => m.text).join('\n')
      : QUICK_PROMPTS[topic] || `Hello, I have an inquiry regarding ${topic}.`);

  const compiledWhatsAppMessage = [
    `Hello Offside Apparell Team (${topic})`,
    visitorName.trim() ? `Name: ${visitorName.trim()}` : null,
    `Message: ${latestInquiryText}`,
  ]
    .filter(Boolean)
    .join('\n');

  const whatsappUrl = `https://wa.me/${DEFAULT_WHATSAPP_DIGITS}?text=${encodeURIComponent(
    compiledWhatsAppMessage
  )}`;

  const appendVisitorMessage = (rawText: string) => {
    const clean = rawText.trim();
    if (!clean) return;
    const now = currentTimeLabel();
    setMessages((prev) => [
      ...prev,
      {
        id: `v-${Date.now()}`,
        sender: 'visitor',
        text: clean,
        timestamp: now,
      },
      {
        id: `a-${Date.now() + 1}`,
        sender: 'agent',
        text: `Thanks${visitorName.trim() ? `, ${visitorName.trim()}` : ''}! Your ${topic} inquiry is ready—click "Continue on WhatsApp" below to open a direct live WhatsApp chat with our desk.`,
        timestamp: now,
      },
    ]);
    setDraft('');
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    appendVisitorMessage(draft);
  };

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard?.writeText(compiledWhatsAppMessage);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end">
      {isOpen && (
        <div
          role="dialog"
          aria-label="WhatsApp Live Chat"
          className="mb-3 w-[calc(100vw-2.5rem)] sm:w-[370px] bg-white border border-slate-200 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[78vh]"
        >
          {/* Chat Header */}
          <div className="bg-[#0B1B3B] text-white px-4 py-3.5 flex items-center justify-between border-b-2 border-[#16A34A]">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#16A34A] text-white flex items-center justify-center shrink-0">
                <MessageCircle className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs sm:text-sm font-extrabold uppercase tracking-wide leading-none">
                  Live Chat · WhatsApp
                </h3>
                <span className="text-[10px] font-mono text-emerald-300 block mt-1">
                  +{DEFAULT_WHATSAPP_DIGITS} · Direct Desk Handoff
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close live chat"
              className="p-1.5 text-slate-300 hover:text-white rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Brand / Division Selector */}
          <div className="px-4 py-2.5 bg-[#F6F8FC] border-b border-slate-200 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="wa-chat-topic"
                className="text-[10px] font-bold uppercase tracking-wider text-slate-500 shrink-0"
              >
                Department:
              </label>
              <select
                id="wa-chat-topic"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                className="flex-1 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-[#0B1B3B] px-2.5 py-1.5 focus:outline-none focus:border-[#0B1B3B]"
              >
                {CHAT_TOPICS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>

            <input
              type="text"
              value={visitorName}
              onChange={(e) => setVisitorName(e.target.value)}
              placeholder="Your name or organisation (optional)"
              aria-label="Your name or organisation"
              className="w-full bg-white border border-slate-200 rounded-lg text-xs text-[#0B1B3B] placeholder:text-slate-400 px-2.5 py-1.5 focus:outline-none focus:border-[#0B1B3B]"
            />
          </div>

          {/* Message Feed */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-white min-h-[190px] max-h-[260px]">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.sender === 'visitor' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                    msg.sender === 'visitor'
                      ? 'bg-[#0B1B3B] text-white'
                      : 'bg-[#F6F8FC] border border-slate-200 text-[#0B1B3B]'
                  }`}
                >
                  {msg.text}
                </div>
                <span className="text-[10px] font-mono text-slate-400 mt-1 px-1">
                  {msg.sender === 'visitor' ? 'You' : 'Offside Apparell Desk'} · {msg.timestamp}
                </span>
              </div>
            ))}
            <div ref={scrollEndRef} />
          </div>

          {/* Quick Topic Prompt */}
          <div className="px-4 py-2 bg-[#F6F8FC] border-t border-slate-200 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() =>
                appendVisitorMessage(
                  QUICK_PROMPTS[topic] || `Hello, I have a question about ${topic}.`
                )
              }
              className="text-[11px] font-semibold text-[#0B1B3B] hover:text-[#D62328] truncate cursor-pointer text-left"
            >
              Use quick prompt: "{QUICK_PROMPTS[topic] || `Inquire about ${topic}`}"
            </button>
          </div>

          {/* Composer & Live WhatsApp Handoff */}
          <div className="p-3 bg-white border-t border-slate-200 space-y-2.5">
            <form onSubmit={handleSend} className="flex items-center gap-2">
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Type your message..."
                aria-label="Live chat message"
                className="flex-1 bg-[#F6F8FC] border border-slate-200 rounded-lg text-xs text-[#0B1B3B] placeholder:text-slate-400 px-3 py-2 focus:outline-none focus:border-[#0B1B3B]"
              />
              <button
                type="submit"
                disabled={!draft.trim()}
                aria-label="Send message to chat"
                className="p-2 bg-[#0B1B3B] hover:bg-[#152D5C] disabled:opacity-40 text-white rounded-lg transition-colors cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>

            <div className="flex items-center gap-2">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 py-2.5 px-4 bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold uppercase tracking-wider rounded-lg transition-colors flex items-center justify-center gap-2 shadow-sm"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Continue on WhatsApp</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <button
                type="button"
                onClick={() => void handleCopySummary()}
                title="Copy WhatsApp message"
                aria-label="Copy WhatsApp inquiry text"
                className="px-3 py-2.5 bg-[#F6F8FC] hover:bg-slate-100 border border-slate-200 text-[#0B1B3B] rounded-lg transition-colors cursor-pointer shrink-0"
              >
                {copied ? (
                  <Check className="w-4 h-4 text-emerald-600" />
                ) : (
                  <Copy className="w-4 h-4 text-slate-600" />
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Launcher Button */}
      <button
        type="button"
        onClick={onToggle}
        aria-label={isOpen ? 'Close WhatsApp live chat' : 'Open WhatsApp live chat'}
        className="px-4 py-3 bg-[#16A34A] hover:bg-[#15803D] text-white rounded-xl shadow-[0_10px_28px_rgba(11,27,59,0.22)] flex items-center gap-2.5 text-xs font-bold uppercase tracking-wider transition-all hover:-translate-y-0.5 cursor-pointer"
      >
        {isOpen ? <X className="w-4 h-4" /> : <MessageCircle className="w-4 h-4" />}
        <span>{isOpen ? 'Close Chat' : 'WhatsApp Chat'}</span>
      </button>
    </div>
  );
};
