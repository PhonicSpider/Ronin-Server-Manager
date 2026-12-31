// The warning for a game that is slow to shut down (`slowShutdown` in its config).
export function shutdownWarning(game) {
    if (!game?.slowShutdown) return null;
    return {
        line: 'Shutting down can take about a minute.',
        box: `${game.meta.displayName} can take about a minute to shut down, so a restart takes that much longer.`,
    };
}
