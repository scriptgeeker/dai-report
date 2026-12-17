import { Search, Settings2 } from 'lucide-react';
import type { AIConfig } from '../types';
import { activeProvider, isAIConfigured } from '../lib/ai';

interface TopBarProps {
  ai: AIConfig;
  onSearch: () => void;
  onSettings: () => void;
}

export function TopBar({ ai, onSearch, onSettings }: TopBarProps) {
  const ready = isAIConfigured(ai);
  const provider = activeProvider(ai);
  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          日
        </span>
        <div className="brand-text">
          <strong>日报</strong>
          <span>工作记录</span>
        </div>
      </div>

      <button type="button" className="search-trigger" onClick={onSearch}>
        <Search size={15} />
        <span>搜索日报内容…</span>
        <kbd>Ctrl K</kbd>
      </button>

      <button
        type="button"
        className={`ai-chip ${ready ? 'is-ready' : ''}`}
        onClick={onSettings}
        title="AI 服务设置"
      >
        <span className="ai-dot" />
        <span className="ai-label">
          {ready ? `${provider.name} · ${provider.model}` : 'AI 未配置'}
        </span>
        <Settings2 size={14} />
      </button>
    </header>
  );
}
