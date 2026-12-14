import { Menu, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { ElementType, ReactNode } from 'react';
export interface NavItem { label: string; href: string; current?: boolean; }
export interface NavBarProps { /** Brand text shown at left. */ brand: string; /** Destination for the brand. */ homeHref?: string; /** Navigation entries. */ items: NavItem[]; /** Additional action rendered at right of links. */ action?: ReactNode; /** Anchor component to render links with (e.g. a router-aware adapter that maps href to SPA navigation). Defaults to 'a'. */ linkAs?: ElementType; }
export function NavBar({ brand, homeHref = '/', items, action, linkAs }: NavBarProps) {
  const [open, setOpen] = useState(false);
  const nav = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const linksId = useId();
  const LinkComp: ElementType = linkAs ?? 'a';

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: Event) => {
      if (event.target instanceof Node && !nav.current?.contains(event.target)) setOpen(false);
    };
    const desktop = window.matchMedia('(min-width: 701px)');
    const close = () => setOpen(false);
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    desktop.addEventListener('change', close);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
      desktop.removeEventListener('change', close);
    };
  }, [open]);

  return (
    <header className="ui-navbar">
      <nav
        ref={nav}
        className="ui-navbar__inner"
        aria-label="主要導覽"
        onKeyDown={event => {
          if (open && event.key === 'Escape') {
            setOpen(false);
            toggle.current?.focus();
          }
        }}
      >
        <LinkComp className="ui-navbar__brand" href={homeHref} onClick={() => setOpen(false)}>
          {brand}
        </LinkComp>
        <button
          ref={toggle}
          className="ui-navbar__toggle"
          type="button"
          aria-label={open ? '關閉選單' : '開啟選單'}
          aria-controls={linksId}
          aria-expanded={open}
          onClick={() => setOpen(value => !value)}
        >
          {open ? <X /> : <Menu />}
        </button>
        <div id={linksId} className={`ui-navbar__links ${open ? 'ui-navbar__links--open' : ''}`}>
          {items.map(item => (
            <LinkComp key={item.href} className="ui-navbar__link" href={item.href}
              aria-current={item.current ? 'page' : undefined} onClick={() => setOpen(false)}>
              {item.label}
            </LinkComp>
          ))}
          {action}
        </div>
      </nav>
    </header>
  );
}
