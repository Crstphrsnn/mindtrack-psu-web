import React, {useEffect,useState} from 'react';
import {useNavigate} from 'react-router-dom';
import mindtrackEmblem from '../../assets/mindtrack-emblem.png';
import {api} from '../../services/api';
import {useAuth} from '../../context/AuthContext';
import PasswordField from '../../components/PasswordField';

export default function ResetPassword(){
  const navigate=useNavigate();const {updatePassword}=useAuth();
  const [status,setStatus]=useState('checking'),[password,setPassword]=useState(''),[confirmPassword,setConfirmPassword]=useState('');
  const [error,setError]=useState(''),[saving,setSaving]=useState(false);
  const code=new URLSearchParams(window.location.search).get('oobCode')||'';
  useEffect(()=>{let live=true;
    if(!code){setStatus('invalid');setError('Open the password reset link sent to your email.');return;}
    api(`/auth/reset-valid?code=${encodeURIComponent(code)}`).then(()=>{if(live)setStatus('ready');}).catch(()=>{if(live){setStatus('invalid');setError('This password reset link is invalid or expired.');}});
    return()=>{live=false;};
  },[code]);
  async function submit(e){e.preventDefault();if(saving||status!=='ready')return;
    // Read the submitted fields, including browser/password-manager autofill.
    const fields=new FormData(e.currentTarget);
    const nextPassword=String(fields.get('new-password')||'');
    const confirmation=String(fields.get('confirm-new-password')||'');
    const bytes=new TextEncoder().encode(nextPassword).length;
    setError('');
    if(bytes<8||bytes>72){setError('Password must contain 8 to 72 UTF-8 bytes.');return;}
    if(nextPassword!==confirmation){setError('New password and confirmation do not match.');return;}
    setSaving(true);try{await updatePassword(nextPassword,code);navigate('/login?reset=success',{replace:true});}
    catch(err){setError(err.message||'Unable to reset password.');}finally{setSaving(false);}
  }
  return <div className="auth-page"><div className="auth-card"><img src={mindtrackEmblem} alt="MindTrack logo" className="auth-logo-image"/>
    <h1>Reset Password</h1><p>Create a new password for your MindTrack account.</p>
    {status==='checking'&&<p role="status">Checking your reset link...</p>}
    {status==='ready'&&<form onSubmit={submit} noValidate><PasswordField label="New Password" name="new-password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete="new-password" hint="Use at least 8 characters and no more than 72 UTF-8 bytes." required/>
      <PasswordField label="Confirm New Password" name="confirm-new-password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} autoComplete="new-password" hint={confirmPassword&&password!==confirmPassword?"Passwords do not match.":"Enter the same new password again."} hintTone={confirmPassword&&password!==confirmPassword?"error":"neutral"} required/>
      {error&&<div className="error-box" role="alert">{error}</div>}
      <button type="submit" className="primary-button" disabled={saving}>{saving?'Updating...':'Update Password'}</button>
    </form>}
    {status==='invalid'&&<><div className="error-box" role="alert">{error}</div><button className="primary-button" type="button" onClick={()=>navigate('/forgot-password')}>Request New Reset Link</button></>}
  </div></div>;
}
