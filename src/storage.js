let db;
function run(mode, op) {
  db ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('ada-courses', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('courses', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return db.then(
    (connection) =>
      new Promise((resolve, reject) => {
        const tx = connection.transaction('courses', mode);
        const request = op(tx.objectStore('courses'));
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error);
      }),
  );
}
export const list = () => run('readonly', (s) => s.getAll());
export const save = (c) => run('readwrite', (s) => s.put(c));
export const remove = (id) => run('readwrite', (s) => s.delete(id));
