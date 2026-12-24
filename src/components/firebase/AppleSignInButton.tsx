'use client';

import AppleIcon from '@mui/icons-material/Apple';
import Button from '@mui/material/Button';

/** Black button following Apple's guidelines, as large as the Google button. */
export default function AppleSignInButton({
  onClick,
  label,
  disabled,
}: {
  onClick: () => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <Button
      onClick={onClick}
      disabled={disabled}
      startIcon={<AppleIcon />}
      sx={{
        backgroundColor: '#000',
        color: '#fff',
        textTransform: 'none',
        fontWeight: 500,
        fontSize: '14px',
        paddingX: '24px',
        paddingY: '10px',
        '&:hover': { backgroundColor: '#222' },
      }}
    >
      {label}
    </Button>
  );
}
