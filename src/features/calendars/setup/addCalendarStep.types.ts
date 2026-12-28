export interface AddCalendarStepProps {
  onBusyChange: (busy: boolean) => void;
  onBack?: () => void;
  onClose: () => void;
  onConnected?: () => void;
}
