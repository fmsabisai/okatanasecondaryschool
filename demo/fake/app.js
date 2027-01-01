const apps = [];
export const initializeApp = (options, name = '[DEFAULT]') => { const app = { name, options }; apps.push(app); return app; };
export const getApps = () => [...apps]; export const getApp = (name = '[DEFAULT]') => apps.find((a) => a.name === name); export const deleteApp = async (app) => { apps.splice(apps.indexOf(app), 1); };
