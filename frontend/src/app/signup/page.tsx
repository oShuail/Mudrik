'use client';
// Client sign-up (studio accounts are made by the Mudrik team).
import {Suspense} from 'react';
import AuthForm from '../../components/platform/AuthForm';

export default function SignupPage() {
  return <Suspense><AuthForm mode="signup" /></Suspense>;
}
