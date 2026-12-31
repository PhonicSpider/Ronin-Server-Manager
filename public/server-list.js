// The list the main process sends does not say when a server started; the window
// learnt that from the status change, so it carries it over.
export function keepStartTimes(previous, next) {
    return next.map(server => {
        const startedAt = server.status === 'Online' && previous.find(one => one.id === server.id)?.startedAt;
        return startedAt ? { ...server, startedAt } : server;
    });
}
