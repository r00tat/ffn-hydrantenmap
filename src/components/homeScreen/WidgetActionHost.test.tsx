// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const atemschutzHandler = vi.fn();
const zusagenHandler = vi.fn();
const showSnackbar = vi.fn();
const runnerProps = vi.fn();

vi.mock('../Atemschutz/atemschutzWidgetAction', () => ({
  default: () => atemschutzHandler,
}));
vi.mock('./zusagenWidgetAction', () => ({ default: () => zusagenHandler }));
vi.mock('../providers/SnackbarProvider', () => ({ useSnackbar: () => showSnackbar }));
vi.mock('./WidgetActionRunner', () => ({
  default: (props: unknown) => {
    runnerProps(props);
    return null;
  },
}));

import WidgetActionHost from './WidgetActionHost';

beforeEach(() => vi.clearAllMocks());

describe('WidgetActionHost', () => {
  it('gibt dem Runner die Handler je Widget-Typ und die Snackbar', () => {
    render(<WidgetActionHost />);
    const props = runnerProps.mock.calls[0][0] as {
      handlers: Record<string, unknown>;
      onMessage: (text: string) => void;
    };
    expect(props.handlers).toEqual({ atemschutz: atemschutzHandler, zusagen: zusagenHandler });
    props.onMessage('Druckabfrage FF Muster Trupp 1 gespeichert');
    expect(showSnackbar).toHaveBeenCalledWith('Druckabfrage FF Muster Trupp 1 gespeichert', 'info');
  });
});
