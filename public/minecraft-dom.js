// Builds the Minecraft screens. Names from the internet are only ever set as text.

export function element(tag, properties = {}, ...children) {
    const node = Object.assign(document.createElement(tag), properties);
    node.append(...children.filter(child => child || child === 0));
    return node;
}

export const button = (text, onclick, kind = 'btn-outline') => element('button', { type: 'button', className: `btn ${kind}`, textContent: text, onclick });

export const text = (tag, className, textContent) => element(tag, { className, textContent });

// A mod's or pack's picture, or its first letter when it has none.
export function picture(icon, name, className) {
    return icon
        ? element('img', { src: icon, alt: '', className })
        : element('span', { className: `${className} mc-letter`, textContent: (name || '?').charAt(0).toUpperCase() });
}
