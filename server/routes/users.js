// @ts-check

import _ from 'lodash';
import i18next from 'i18next';
import { create, findAll, findById, remove, update, validate } from '../lib/users.js';
import { existsByUser } from '../lib/tasks.js';

const getUserId = (req) => Number(req.params.id);
const getCurrentUserId = (req) => _.get(req, 'user.id', null);
const getFormData = (req) => _.get(req.body, 'data', {});

const findTargetUserId = (req, reply) => {
  const userId = getUserId(req);
  if (!Number.isInteger(userId)) {
    reply.callNotFound();
    return null;
  }
  return userId;
};

// Редактировать и удалять можно только самого себя
const isSelf = (req, userId) => getCurrentUserId(req) === userId;

export default (app) => {
  app
    .get('/users', { name: 'users' }, async (req, reply) => {
      const allUsers = await findAll(app.db);
      reply.render('users/index', {
        users: allUsers,
        currentUserId: getCurrentUserId(req),
      });
      return reply;
    })
    .get('/users/new', { name: 'newUser' }, (_req, reply) => {
      reply.render('users/new', { user: {} });
    })
    .get(
      '/users/:id/edit',
      { name: 'editUser', preValidation: app.authenticate },
      async (req, reply) => {
        const userId = findTargetUserId(req, reply);
        if (userId === null) {
          return reply;
        }

        if (!isSelf(req, userId)) {
          req.flash('error', i18next.t('flash.users.denied'));
          reply.redirect(app.reverse('users'));
          return reply;
        }

        const user = await findById(app.db, userId);
        if (!user) {
          return reply.callNotFound();
        }

        reply.render('users/edit', { user, errors: {} });
        return reply;
      },
    )
    .post('/users', async (req, reply) => {
      const data = getFormData(req);
      const errors = await validate(app.db, data);

      if (!_.isEmpty(errors)) {
        req.flash('error', i18next.t('flash.users.create.error'));
        reply.render('users/new', { user: data, errors });
        return reply;
      }

      await create(app.db, data);
      req.flash('info', i18next.t('flash.users.create.success'));
      reply.redirect(app.reverse('root'));
      return reply;
    })
    .patch(
      '/users/:id',
      { name: 'updateUser', preValidation: app.authenticate },
      async (req, reply) => {
        const userId = findTargetUserId(req, reply);
        if (userId === null) {
          return reply;
        }

        if (!isSelf(req, userId)) {
          req.flash('error', i18next.t('flash.users.denied'));
          reply.redirect(app.reverse('users'));
          return reply;
        }

        const data = getFormData(req);
        const errors = await validate(app.db, data, { id: userId });

        if (!_.isEmpty(errors)) {
          req.flash('error', i18next.t('flash.users.update.error'));
          reply.render('users/edit', {
            user: { ..._.omit(data, 'password'), id: userId },
            errors,
          });
          return reply;
        }

        await update(app.db, userId, data);
        req.flash('info', i18next.t('flash.users.update.success'));
        reply.redirect(app.reverse('users'));
        return reply;
      },
    )
    .delete(
      '/users/:id',
      { name: 'deleteUser', preValidation: app.authenticate },
      async (req, reply) => {
        const userId = findTargetUserId(req, reply);
        if (userId === null) {
          return reply;
        }

        if (!isSelf(req, userId)) {
          req.flash('error', i18next.t('flash.users.denied'));
          reply.redirect(app.reverse('users'));
          return reply;
        }

        // пользователя, связанного хотя бы с одной задачей, удалить нельзя
        if (await existsByUser(app.db, userId)) {
          req.flash('error', i18next.t('flash.users.delete.error'));
          reply.redirect(app.reverse('users'));
          return reply;
        }

        await remove(app.db, userId);
        await req.logOut();
        req.flash('info', i18next.t('flash.users.delete.success'));
        reply.redirect(app.reverse('users'));
        return reply;
      },
    );
};
