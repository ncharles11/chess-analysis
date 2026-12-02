import type { ComponentPropsWithoutRef, ElementType, ReactNode } from 'react';

type GlassPanelProps<T extends ElementType> = {
  as?: T;
  children?: ReactNode;
  /** 'hud' = denser blur / darker tint for overlays on the 3D scene. */
  variant?: 'surface' | 'hud';
} & Omit<ComponentPropsWithoutRef<T>, 'as' | 'children'>;

/** Liquid Glass surface (architecture.md §9.2). Styling lives in styles/index.css. */
export function GlassPanel<T extends ElementType = 'section'>({
  as,
  variant = 'surface',
  className = '',
  children,
  ...rest
}: GlassPanelProps<T> & { className?: string }) {
  const Tag: ElementType = as ?? 'section';
  return (
    <Tag className={`${variant === 'hud' ? 'glass-hud' : 'glass'} ${className}`} {...rest}>
      {children}
    </Tag>
  );
}
