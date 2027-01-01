/** Address of a file in public/. The site can live at / (Firebase) or in a folder (GitHub Pages). */
export const asset = (file) => `${import.meta.env.BASE_URL || '/'}${String(file).replace(/^\//, '')}`;
