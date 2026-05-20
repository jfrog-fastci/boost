const fs = require('fs');

let html = fs.readFileSync('snippet.html', 'utf8');

// Convert class to className
html = html.replace(/class=/g, 'className=');

// Convert for to htmlFor
html = html.replace(/for=/g, 'htmlFor=');

// Fix self-closing tags
html = html.replace(/<input([^>]*?)>/g, (match, p1) => {
  if (p1.endsWith('/')) return match;
  return `<input${p1} />`;
});
html = html.replace(/<br>/g, '<br />');
html = html.replace(/<img([^>]*?)>/g, (match, p1) => {
  if (p1.endsWith('/')) return match;
  return `<img${p1} />`;
});

// Convert style="height: 1%;" to style={{ height: "1%" }}
html = html.replace(/style="([^"]*)"/g, (match, p1) => {
  const styles = p1.split(';').filter(s => s.trim()).map(s => {
    const [key, value] = s.split(':');
    const camelKey = key.trim().replace(/-([a-z])/g, (g) => g[1].toUpperCase());
    return `${camelKey}: "${value.trim()}"`;
  });
  return `style={{ ${styles.join(', ')} }}`;
});

// Convert fill-rule to fillRule
html = html.replace(/fill-rule/g, 'fillRule');
// Convert stroke-width to strokeWidth
html = html.replace(/stroke-width/g, 'strokeWidth');
// Convert stroke-linecap to strokeLinecap
html = html.replace(/stroke-linecap/g, 'strokeLinecap');
// Convert stroke-linejoin to strokeLinejoin
html = html.replace(/stroke-linejoin/g, 'strokeLinejoin');

fs.writeFileSync('snippet.jsx', html);
