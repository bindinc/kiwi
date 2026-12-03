export function registerAgentStatusSlice(actionRouter, runtime) {
    if (!actionRouter || typeof actionRouter.registerMany !== 'function' || !runtime) {
        return;
    }

    actionRouter.registerMany({
        'agent-status.toggle-menu'(_payload, context) {
            runtime.toggleStatusMenu(context.event);
        },
        'agent-status.set'(payload, context) {
            const statusFromElement = context.element?.dataset?.statusOption;
            const requestedStatus = payload.status || statusFromElement;
            if (!requestedStatus) {
                return;
            }

            return runtime.setAgentStatus(requestedStatus);
        },
        'agent-status.set-duration'(_payload, context) {
            context.event.preventDefault();
            const fields = context.element.elements;
            return runtime.setAgentStatus(fields.status.value, { duration: fields.duration.value });
        },
        'agent-status.reset'() {
            return runtime.setAgentStatus('ready', { reset: true });
        }
    });
}
