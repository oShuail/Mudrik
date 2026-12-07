'use client';
// Sign in: clients and studios (the account decides where you land).
import {Suspense} from 'react';
import AuthForm from '../../components/platform/AuthForm';

export default function LoginPage() {
  return <Suspense><AuthForm mode="signin" /></Suspense>;
}
