import React, { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';
import { api } from '../services/api';
import { auth, firebaseEnabled } from '../services/mysqlData';
import { PRIVACY_NOTICE_VERSION } from '../utils/privacyConsent';
import { validateGenderIdentity } from '../utils/genderOptions.mjs';
import IdleSessionGuard from '../components/IdleSessionGuard';
import { PH_MOBILE_FORMAT_ERROR, normalizePhilippineMobile, areSamePhilippineMobileNumbers } from '../utils/philippineMobile';

const AuthContext = createContext(null);
const VALID_ROLES = ['student','teaching','non_teaching','counselor'];
const institutional = email => /^[^\s@]+@psu\.edu\.ph$/i.test(String(email || '').trim());
const studentEmail = email => /^\d{2}ln\d{4}_ms@psu\.edu\.ph$/i.test(String(email || '').trim());
function authError(code,message) { const err=new Error(message); err.code=code; return err; }

export function AuthProvider({children}) {
  const [user,setUser]=useState(null);
  const [loading,setLoading]=useState(true);
  function saveUser(profile) { auth.currentUser=profile ? {uid:profile.id,email:profile.email} : null; setUser(profile); }

  useEffect(()=>{
    let mounted=true;
    api('/auth/me').then(({user:profile})=>{ if(mounted) saveUser(profile); })
      .catch(()=>{ if(mounted) saveUser(null); })
      .finally(()=>{ if(mounted) setLoading(false); });
    return ()=>{mounted=false;};
  },[]);

  async function register(details) {
    const role=details?.role;
    const email=String(details?.email||'').trim().toLowerCase();
    const department=String(details?.department||'').trim();
    const phoneNumber=normalizePhilippineMobile(details?.phoneNumber);
    const contactPersonPhone=normalizePhilippineMobile(details?.contactPersonPhone);
    if(!VALID_ROLES.includes(role)) throw authError('auth/invalid-role','Invalid registration role.');
    if(!institutional(email)) throw authError('auth/institutional-email-required','Registration requires an official @psu.edu.ph email.');
    if(role==='student' && !studentEmail(email)) throw authError('auth/invalid-student-institutional-email','Student email must match YYlnNNNN_ms@psu.edu.ph.');
    if(['student','counselor'].includes(role) && !department) throw new Error(role==='counselor'?'Assigned college or office is required for counselor accounts.':'College or office is required.');
    if(role==='student' && !details.program) throw new Error('Program is required for student accounts.');
    if(!String(details?.name||'').trim()) throw new Error('Full name is required.');
    if(!String(details?.userNumber||'').trim()) throw new Error(role==='student'?'Student number is required.':'Employee number is required.');
    validateGenderIdentity(details.gender, details.genderSelfDescription);
    if(!/^09\d{9}$/.test(phoneNumber)) throw new Error(PH_MOBILE_FORMAT_ERROR);
    if(!String(details.address||'').trim()) throw new Error('Address is required.');
    if(role==='student') {
      if(!details.contactPersonName) throw new Error('Emergency contact name is required.');
      if(!/^09\d{9}$/.test(contactPersonPhone) || areSamePhilippineMobileNumbers(phoneNumber,contactPersonPhone)) throw new Error('Enter a valid, different emergency contact number.');
      // Students may register as Pending approval before a counselor is assigned.
      // The server assigns only an approved, verified counselor during Super Admin approval.
    }
    if(details.privacyConsent?.accepted!==true || details.privacyConsent?.version!==PRIVACY_NOTICE_VERSION) throw new Error('Please accept the current MindTrack Privacy Notice.');
    const created=await api('/auth/register',{method:'POST',body:{...details,email,department,phoneNumber,contactPersonPhone}});
    saveUser(null);
    return created;
  }
  async function login(email,password) {
    const result=await api('/auth/login',{method:'POST',body:{email,password}});
    saveUser(result.user);
    try { localStorage.setItem('mindtrack:session-last-interaction', JSON.stringify({ userId: result.user.id, at: Date.now() })); } catch {}
    return result.user;
  }
  const logout = useCallback(async () => {
    try { await api('/auth/logout',{method:'POST'}); }
    finally {
      try { localStorage.removeItem('mindtrack:session-last-interaction'); } catch {}
      auth.currentUser = null;
      setUser(null);
    }
  }, []);
  async function updateProfile(changes) {
    if(!user) throw new Error('Sign in to update your profile.');
    const payload={
      phoneNumber:normalizePhilippineMobile(changes.phoneNumber),address:String(changes.address||'').trim(),
      facebookAccount:String(changes.facebookAccount||'').trim(),
      contactPersonName:String(changes.contactPersonName||'').trim(),contactPersonPhone:normalizePhilippineMobile(changes.contactPersonPhone),
    };
    if(!/^09\d{9}$/.test(payload.phoneNumber)) throw new Error(PH_MOBILE_FORMAT_ERROR);
    if(!payload.address) throw new Error('Address is required.');
    if(user.role==='student' && (!payload.contactPersonName || !/^09\d{9}$/.test(payload.contactPersonPhone) || areSamePhilippineMobileNumbers(payload.phoneNumber,payload.contactPersonPhone))) throw new Error('Enter valid emergency contact information.');
    const {user:next}=await api('/me/profile',{method:'POST',body:payload});
    saveUser(next);return next;
  }
  async function resetPassword(email) {
    if(!institutional(email)) throw authError('auth/institutional-email-required','Enter your PSU institutional email address.');
    const result=await api('/auth/forgot-password',{method:'POST',body:{email}});
    return result.status;
  }
  async function resendVerificationEmail(email,password) {
    const result=await api('/auth/resend-verification',{method:'POST',body:{email,password}});
    return result.status;
  }
  async function confirmEmailAction(code) {
    if(!code) return false;
    await api('/auth/verify-email',{method:'POST',body:{code}});
    return true;
  }
  async function updatePassword(password,code='',currentPassword='') {
    if(password.length<8) throw new Error('Password must contain at least 8 characters.');
    const result=code
      ? await api('/auth/reset-password',{method:'POST',body:{code,password}})
      : await api('/auth/change-password',{method:'POST',body:{password,currentPassword}});
    return result.status;
  }
  const value=useMemo(()=>({user,loading,login,logout,register,updateProfile,resetPassword,resendVerificationEmail,confirmEmailAction,updatePassword,firebaseEnabled}),[user,loading]);
  return <AuthContext.Provider value={value}>
    {children}
    {user?.id && <IdleSessionGuard key={user.id} userId={user.id} onLogout={logout} />}
  </AuthContext.Provider>;
}
export function useAuth() {
  const context=useContext(AuthContext);
  if(!context) throw new Error('useAuth must be used inside AuthProvider.');
  return context;
}
