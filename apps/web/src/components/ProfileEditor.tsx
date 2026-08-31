import { useRef, useState } from 'react';
import { Camera, Loader2, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { Modal, Button, Input } from '@/components/ui';
import { authApi } from '@/api/auth';
import { filesApi } from '@/api/resources';
import { ApiError } from '@/api/http';

export function ProfileEditor({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user: profile, refresh, signOut } = useAuth();
  const fileRef = useRef<HTMLInputElement>(null);

  const [fullName, setFullName] = useState(profile?.fullName ?? '');
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatarUrl ?? '');
  // The phone IS the login now, so it is shown as-is rather than decoded out of
  // a synthetic email address.
  const displayPhone = profile?.phone ?? '';
  const [uploading, setUploading] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  if (!open) return null;

  const handleUpload = async (file: File) => {
    setUploading(true);
    setProfileMsg(null);
    try {
      // The server validates the type and size and picks the storage key; the
      // browser's filename is never used for anything.
      const stored = await filesApi.upload(file, 'image', 'avatars');
      setAvatarUrl(stored.url);
    } catch (err) {
      setProfileMsg({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Failed to upload photo. Please try again.',
      });
    } finally {
      setUploading(false);
    }
  };

  const handleSaveProfile = async () => {
    if (!profile) return;
    setSavingProfile(true);
    setProfileMsg(null);
    try {
      await authApi.updateMe({ fullName, avatarUrl: avatarUrl || null });
      setProfileMsg({ type: 'ok', text: 'Profile updated successfully.' });
      await refresh();
    } catch (err) {
      setProfileMsg({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Could not save your profile.',
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async () => {
    setPasswordMsg(null);
    if (newPassword.length < 10) {
      setPasswordMsg({ type: 'err', text: 'New password must be at least 10 characters.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMsg({ type: 'err', text: 'New passwords do not match.' });
      return;
    }
    setSavingPassword(true);
    try {
      // The current password is required now. Without it, an unattended session
      // was enough to take an account over permanently.
      await authApi.changePassword(currentPassword, newPassword);
      setPasswordMsg({
        type: 'ok',
        text: 'Password changed. Signing you out of every device…',
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      // Changing the password revokes every session, including this one.
      setTimeout(() => void signOut(), 1500);
    } catch (err) {
      setPasswordMsg({
        type: 'err',
        text: err instanceof ApiError ? err.message : 'Could not change your password.',
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const initials = (profile?.fullName ?? '?').charAt(0).toUpperCase();

  return (
    <Modal open={open} onClose={onClose} title="My Profile" size="md">
      <div className="space-y-8">
        {/* Photo + Name section */}
        <div>
          <h3 className="mb-4 text-sm font-semibold uppercase tracking-wide text-slate-500">Profile</h3>

          {/* Avatar */}
          <div className="mb-4 flex items-center gap-4">
            <div className="relative">
              {avatarUrl ? (
                <img src={avatarUrl} alt="Avatar" className="h-20 w-20 rounded-full object-cover ring-2 ring-slate-200" />
              ) : (
                <div className="flex h-20 w-20 items-center justify-center rounded-full bg-sky-100 text-2xl font-semibold text-sky-700">
                  {initials}
                </div>
              )}
              <button
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full bg-sky-600 text-white shadow-sm transition hover:bg-sky-700 disabled:opacity-50"
              >
                {uploading ? <Loader2 size={14} className="animate-spin" /> : <Camera size={14} />}
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) handleUpload(f); }}
              />
            </div>
            <div>
              <p className="text-sm font-medium text-slate-700">{displayPhone}</p>
              <p className="text-xs text-slate-400">Click the camera icon to change your photo</p>
            </div>
          </div>

          <div className="space-y-4">
            <Input label="Full Name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
            <Input label="Phone number" value={displayPhone} disabled />
            {profileMsg && (
              <p className={`text-sm ${profileMsg.type === 'ok' ? 'text-emerald-600' : 'text-rose-600'}`}>{profileMsg.text}</p>
            )}
            <div className="flex justify-end">
              <Button onClick={handleSaveProfile} disabled={savingProfile || !fullName.trim()}>
                {savingProfile ? 'Saving...' : 'Save Profile'}
              </Button>
            </div>
          </div>
        </div>

        {/* Password section */}
        <div className="border-t border-slate-100 pt-6">
          <h3 className="mb-4 text-sm font-semibold uppercase tracking-wide text-slate-500">Change Password</h3>
          <div className="space-y-4">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">
                Current Password
              </label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Your current password"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder-slate-400 transition focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">New Password</label>
              <div className="relative">
                <input
                  type={showNew ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 10 characters"
                  className="w-full rounded-lg border border-slate-300 py-2 pl-3 pr-10 text-sm text-slate-900 placeholder-slate-400 transition focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
                />
                <button
                  type="button"
                  onClick={() => setShowNew(!showNew)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  {showNew ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">Confirm New Password</label>
              <input
                type={showNew ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder-slate-400 transition focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
              />
            </div>
            {passwordMsg && (
              <p className={`text-sm ${passwordMsg.type === 'ok' ? 'text-emerald-600' : 'text-rose-600'}`}>{passwordMsg.text}</p>
            )}
            <div className="flex justify-end">
              <Button onClick={handleChangePassword} disabled={savingPassword || !newPassword || !confirmPassword}>
                {savingPassword ? 'Changing...' : 'Change Password'}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
