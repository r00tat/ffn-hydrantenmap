'use client';

import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { useTranslations } from 'next-intl';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { recordError } from '../firebase/crashlytics';

function WidgetError({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations('firecallDashboard');
  return (
    <Typography variant="body2" color="error" component="div" role="alert">
      {t('widgetError')}{' '}
      <Button size="small" onClick={onRetry}>
        {t('retry')}
      </Button>
    </Typography>
  );
}

/** One broken widget must not take the others with it. */
export default class WidgetErrorBoundary extends Component<
  { widget: string; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    void recordError(error, {
      source: `dashboard-widget-${this.props.widget}`,
      componentStack: info.componentStack ?? '',
    });
  }

  render() {
    return this.state.failed ? (
      <WidgetError onRetry={() => this.setState({ failed: false })} />
    ) : (
      this.props.children
    );
  }
}
