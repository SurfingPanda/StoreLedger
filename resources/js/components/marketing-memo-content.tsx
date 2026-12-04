import { useEffect, useRef } from 'react';

export default function MarketingMemoContent() {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const target = container.current;
    const template = document.getElementById('marketing-memo-content');
    if (!target || !(template instanceof HTMLTemplateElement)) return;

    target.replaceChildren(template.content.cloneNode(true));
    target.dispatchEvent(new Event('marketing-memo-mounted', { bubbles: true }));
    return () => target.replaceChildren();
  }, []);

  return <div className="memo-workspace" ref={container} />;
}
