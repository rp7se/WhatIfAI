// Compatibility entry point. Run only explicitly; no application imports this script.
process.argv[2] ||= 'basic';
await import('./smoke-provider');
export {};
