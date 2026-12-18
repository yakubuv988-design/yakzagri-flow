import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { useWalletStore } from '../stores/walletStore';
import { useFreighterIdentity } from '../hooks/useFreighterIdentity';

function truncateAddress(address: string): string {
  if (!address) return '';
  if (address.length <= 10) return address;
  return `${address.slice(0, 4)}...${address.slice(-4)}`;
}

export default function AppTopNav() {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const { clearFreighterIdentity } = useFreighterIdentity();
  const publicKey = useWalletStore((state) => state.publicKey);
  const network = useWalletStore((state) => state.network);
  const disconnect = useWalletStore((state) => state.disconnect);
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!publicKey) return;
    try {
      await navigator.clipboard.writeText(publicKey);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard may be unavailable; ignore.
    }
  };

  const handleDisconnect = () => {
    logout();
    disconnect();
    clearFreighterIdentity();
    setMenuOpen(false);
    navigate('/');
  };

  return (
    <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3">
      <div className="text-lg font-semibold text-slate-900">Amana</div>
      {publicKey ? (
        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
          >
            <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
            <span className="font-mono">{truncateAddress(publicKey)}</span>
            {network ? (
              <span className="rounded bg-slate-200 px-1.5 py-0.5 text-xs uppercase text-slate-600">
                {network}
              </span>
            ) : null}
          </button>
          {menuOpen ? (
            <div
              role="menu"
              className="absolute right-0 z-20 mt-2 w-56 rounded-md border border-slate-200 bg-white p-2 shadow-lg"
            >
              <div className="px-2 py-1 text-xs text-slate-500">
                {network ? `Network: ${network}` : 'Network: unknown'}
              </div>
              <button
                type="button"
                role="menuitem"
                onClick={handleCopy}
                className="w-full rounded px-2 py-1.5 text-left text-sm text-slate-700 hover:bg-slate-100"
              >
                {copied ? 'Copied!' : 'Copy address'}
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={handleDisconnect}
                className="w-full rounded px-2 py-1.5 text-left text-sm text-red-600 hover:bg-red-50"
              >
                Disconnect Wallet
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </header>
  );
}
