const limit = 25 * 1024 * 1024;
const maxChars = 3000000;
export async function readFiles(files, onFile) {
  if (!files.length) throw Error('Choose at least one file.');
  if (files.reduce((n, f) => n + f.size, 0) > limit)
    throw Error('Choose up to 25 MB of files at a time. Split large files or remove images first.');
  const sources = [];
  for (const file of files) {
    onFile(file.name);
    const ext = file.name.split('.').pop().toLowerCase();
    if (!['pdf', 'docx', 'pptx', 'txt', 'md'].includes(ext))
      throw Error('Unsupported file. Choose PDF, DOCX, PPTX, TXT or MD.');
    let text;
    try {
      if (ext === 'pdf') {
        const pdf = await import('pdfjs-dist/build/pdf.mjs');
        pdf.GlobalWorkerOptions.workerSrc = '/pdf.worker.js';
        const doc = await pdf.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false }).promise;
        const pages = [];
        try {
          for (let i = 1; i <= doc.numPages; i++) {
            const page = await doc.getPage(i);
            pages.push((await page.getTextContent()).items.map((t) => t.str).join(' '));
            page.cleanup();
          }
        } finally {
          await doc.destroy();
        }
        text = pages.join('\n');
      } else if (ext === 'docx') {
        const { default: mammoth } = await import('mammoth/mammoth.browser.js');
        text = (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value;
      } else if (ext === 'pptx') {
        const { default: Zip } = await import('jszip');
        const zip = await Zip.loadAsync(await file.arrayBuffer());
        const slides = zip
          .file(/^ppt\/slides\/slide\d+\.xml$/)
          .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
        const lines = [];
        for (const slide of slides) {
          const xml = new DOMParser().parseFromString(await slide.async('string'), 'application/xml');
          lines.push([...xml.getElementsByTagNameNS('*', 't')].map((t) => t.textContent).join(' '));
        }
        text = lines.join('\n');
      } else text = await file.text();
    } catch {
      throw Error('Could not read ' + file.name + '. Try an unlocked, undamaged copy.');
    }
    text = text.replace(/\s+/g, ' ').trim();
    if (!text)
      throw Error('No text found in ' + file.name + '. Scans and images need a copy with selectable text.');
    sources.push({ name: file.name, text });
  }
  return sources;
}
export function sections(sources) {
  const total = sources.reduce((n, f) => n + f.text.length, 0);
  if (total > maxChars || sources.length > 40)
    throw Error('Split this material into smaller courses (up to 40 files and 3 million characters each).');
  const size = Math.max(4000, Math.ceil(total / 80));
  return sources.flatMap((f) => {
    const parts = [];
    for (let i = 0; i < f.text.length; i += size) parts.push(f.text.slice(i, i + size));
    return parts;
  });
}
export function sample(parts, budget) {
  const size = Math.floor(budget / parts.length);
  return parts.map((t) =>
    t.length <= size
      ? t
      : [0, 0.5, 1]
          .map((f) => {
            const length = Math.floor((size - 4) / 3);
            const start = Math.floor((t.length - length) * f);
            return t.slice(start, start + length);
          })
          .join(' …'),
  );
}
export function lessonText(course, lesson) {
  const parts = sections(course.sources);
  return sample(parts.slice(lesson.from - 1, lesson.to), 11800).join('\n');
}
