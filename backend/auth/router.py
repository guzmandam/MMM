from __future__ import annotations

from fastapi import APIRouter, Depends, Header, HTTPException, status

from backend.auth.schemas import LoginRequest, RegisterRequest, TokenResponse
from backend.auth.service import get_current_user, login_user, register_user
from backend.dependencies import get_auth_repo, get_settings
from backend.responses import ok


router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register")
def register(payload: RegisterRequest, repo=Depends(get_auth_repo)):
    user = register_user(repo, payload.email, payload.display_name, payload.password)
    return ok(user.model_dump())


@router.post("/login", response_model=None)
def login(payload: LoginRequest, repo=Depends(get_auth_repo), settings=Depends(get_settings)):
    token, user = login_user(repo, settings, payload.email, payload.password)
    response = TokenResponse(access_token=token, user=user)
    return ok(response.model_dump())


@router.get("/me")
def me(authorization: str | None = Header(default=None), repo=Depends(get_auth_repo), settings=Depends(get_settings)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing bearer token")
    user = get_current_user(repo, settings, authorization.removeprefix("Bearer ").strip())
    return ok(user.model_dump())


@router.post("/logout")
def logout(authorization: str | None = Header(default=None), repo=Depends(get_auth_repo), settings=Depends(get_settings)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Missing bearer token")
    payload = get_current_user(repo, settings, authorization.removeprefix("Bearer ").strip())
    return ok({"logged_out": True, "user_id": payload.id})
